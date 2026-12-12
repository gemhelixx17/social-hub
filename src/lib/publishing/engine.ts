import { store } from "@/lib/db/store";
import type { PostWithRelations } from "@/lib/db/types";
import { getPlatformAdapter, hydrateDecryptedChannel } from "@/lib/platforms";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const MAX_RETRIES = 3;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isTokenNearExpiry(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const expiryMs = new Date(expiresAt).getTime();
  return expiryMs <= Date.now() + 5 * 60 * 1000;
}

export async function publishSinglePost(
  workspaceId: string,
  postId: string
): Promise<PostWithRelations | null> {
  const post = await store.getPost(workspaceId, postId);
  if (!post) return null;

  await store.updatePost(workspaceId, postId, { status: "publishing" });

  let successCount = 0;
  let failureCount = 0;

  for (const pc of post.postChannels) {
    if (pc.status === "published") {
      successCount++;
      continue;
    }

    const rawChannel = await store.getChannel(workspaceId, pc.channelId);
    if (!rawChannel) {
      failureCount++;
      const errMsg = "Target channel no longer exists in workspace.";
      await store.updatePostChannelState(pc.id, {
        status: "failed",
        errorMessage: errMsg,
      });
      await store.addPublishLog({
        postChannelId: pc.id,
        status: "failed",
        response: null,
        error: errMsg,
      });
      continue;
    }

    const adapter = getPlatformAdapter(rawChannel.platform);
    let activeChannel = rawChannel;

    // Auto-refresh expired or soon-expiring tokens when platform supports refresh
    if (
      (activeChannel.status === "expired" || isTokenNearExpiry(activeChannel.tokenExpiresAt)) &&
      adapter.config.supportsTokenRefresh
    ) {
      try {
        const refreshPlain = activeChannel.refreshTokenEncrypted
          ? decryptSecret(activeChannel.refreshTokenEncrypted)
          : decryptSecret(activeChannel.accessTokenEncrypted);
        const refreshed = await adapter.refreshToken(refreshPlain);
        const updated = await store.updateChannel(workspaceId, activeChannel.id, {
          accessTokenEncrypted: encryptSecret(refreshed.accessToken),
          refreshTokenEncrypted: refreshed.refreshToken
            ? encryptSecret(refreshed.refreshToken)
            : activeChannel.refreshTokenEncrypted,
          tokenExpiresAt: refreshed.expiresInSeconds
            ? new Date(Date.now() + refreshed.expiresInSeconds * 1000).toISOString()
            : activeChannel.tokenExpiresAt,
          status: "connected",
        });
        if (updated) activeChannel = updated;
      } catch (refreshErr) {
        await store.updateChannel(workspaceId, activeChannel.id, { status: "needs_reconnect" });
        const msg =
          refreshErr instanceof Error
            ? `Token refresh failed: ${refreshErr.message}`
            : "Token expired and refresh failed";
        await store.updatePostChannelState(pc.id, {
          status: "failed",
          errorMessage: msg,
        });
        await store.addPublishLog({
          postChannelId: pc.id,
          status: "failed",
          response: null,
          error: msg,
        });
        failureCount++;
        continue;
      }
    }

    const decryptedChannel = hydrateDecryptedChannel(activeChannel);
    const captionToUse = pc.perChannelCaption?.trim() || post.caption;

    let published = false;
    let lastError = "Unknown publishing error";
    let attemptsMade = 0;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      attemptsMade = attempt + 1;
      try {
        const result = await adapter.publish(decryptedChannel, {
          caption: captionToUse,
          mediaUrls: post.mediaUrls,
          contentType: post.contentType,
          firstComment: post.firstComment,
          title: post.title,
        });

        let firstCommentStatus: Record<string, unknown> | undefined;
        if (post.firstComment && adapter.config.supportsFirstComment) {
          try {
            const cmt = await adapter.comment(
              decryptedChannel,
              result.platformPostId,
              post.firstComment
            );
            firstCommentStatus = { firstCommentId: cmt.platformCommentId };
          } catch (cmtErr) {
            firstCommentStatus = {
              firstCommentError:
                cmtErr instanceof Error ? cmtErr.message : "Failed to post first comment",
            };
          }
        }

        await store.updatePostChannelState(pc.id, {
          status: "published",
          platformPostId: result.platformPostId,
          platformPostUrl: result.platformPostUrl,
          errorMessage: null,
          retryCount: attempt,
        });

        await store.addPublishLog({
          postChannelId: pc.id,
          status: "success",
          response: {
            ...result.rawResponse,
            ...firstCommentStatus,
            attempt: attemptsMade,
          },
          error: null,
        });

        await dispatchWorkspaceWebhook({
          workspaceId,
          event: "post.published",
          data: {
            post_id: post.id,
            channel_id: activeChannel.id,
            platform: activeChannel.platform,
            status: "published",
            url: result.platformPostUrl,
          },
        });

        published = true;
        successCount++;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Publishing failed";
        await store.addPublishLog({
          postChannelId: pc.id,
          status: attempt < MAX_RETRIES - 1 ? "retrying" : "failed",
          response: null,
          error: `Attempt ${attemptsMade}/${MAX_RETRIES}: ${lastError}`,
        });

        if (attempt < MAX_RETRIES - 1) {
          await sleep(250 * Math.pow(2, attempt));
        }
      }
    }

    if (!published) {
      failureCount++;
      await store.updatePostChannelState(pc.id, {
        status: "failed",
        errorMessage: lastError,
        retryCount: attemptsMade,
      });

      await dispatchWorkspaceWebhook({
        workspaceId,
        event: "post.failed",
        data: {
          post_id: post.id,
          channel_id: activeChannel.id,
          platform: activeChannel.platform,
          status: "failed",
          error: lastError,
          url: null,
        },
      });
    }
  }

  const finalStatus = failureCount > 0 ? "failed" : "published";
  return store.updatePost(workspaceId, postId, {
    status: finalStatus,
    publishedAt: successCount > 0 && failureCount === 0 ? new Date().toISOString() : null,
  });
}

export async function processDueScheduledPosts(): Promise<{
  checked: number;
  processedPostIds: string[];
}> {
  const due = await store.listDuePosts(new Date().toISOString());
  const processedPostIds: string[] = [];
  for (const post of due) {
    await publishSinglePost(post.workspaceId, post.id);
    processedPostIds.push(post.id);
  }
  return { checked: due.length, processedPostIds };
}
