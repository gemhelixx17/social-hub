import { NextRequest } from "next/server";
import { z } from "zod";
import { assertChannelAllowed, authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import { getPlatformAdapter, hydrateDecryptedChannel } from "@/lib/platforms";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const createCommentSchema = z.object({
  channel_id: z.string().min(1),
  post_id: z.string().min(1),
  text: z.string().min(1).max(2200),
});

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "comments:read");
  if ("response" in auth) return auth.response;

  const channelId = request.nextUrl.searchParams.get("channel_id") || undefined;
  const postId = request.nextUrl.searchParams.get("post_id") || undefined;

  if (channelId) {
    const forbidden = await assertChannelAllowed(auth.ctx, channelId);
    if (forbidden) return forbidden;
  }

  let localComments = await store.listComments(auth.ctx.workspaceId, channelId);
  const allowedIds = auth.ctx.apiKey.allowedChannelIds || [];
  if (allowedIds.length > 0) {
    localComments = localComments.filter((c) => allowedIds.includes(c.channelId));
  }
  let remoteComments: Array<{
    platformCommentId: string;
    platformPostId: string;
    author: string;
    text: string;
    createdAt: string;
  }> = [];

  if (channelId && postId) {
    const channel = await store.getChannel(auth.ctx.workspaceId, channelId);
    if (channel) {
      try {
        const adapter = getPlatformAdapter(channel.platform);
        remoteComments = await adapter.listComments(hydrateDecryptedChannel(channel), postId);
      } catch {
        // Return locally cached comments if remote listing isn't supported
      }
    }
  }

  return auth.ctx.respondSuccess({
    comments: localComments,
    remote_comments: remoteComments,
  });
}

export async function POST(request: NextRequest) {
  const auth = await authenticateV1Request(request, "comments:create");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return auth.ctx.respondError("INVALID_JSON", "Request body must be valid JSON.", 400);
  }

  const parsed = createCommentSchema.safeParse(body);
  if (!parsed.success) {
    return auth.ctx.respondError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "channel_id, post_id, and text are required.",
      400
    );
  }

  const forbidden = await assertChannelAllowed(auth.ctx, parsed.data.channel_id);
  if (forbidden) return forbidden;

  const channel = await store.getChannel(auth.ctx.workspaceId, parsed.data.channel_id);
  if (!channel) {
    return auth.ctx.respondError(
      "CHANNEL_NOT_FOUND",
      `Channel "${parsed.data.channel_id}" not found in workspace.`,
      404
    );
  }

  try {
    const adapter = getPlatformAdapter(channel.platform);
    const decrypted = hydrateDecryptedChannel(channel);
    const result = await adapter.comment(decrypted, parsed.data.post_id, parsed.data.text);

    const saved = await store.createComment({
      workspaceId: auth.ctx.workspaceId,
      channelId: channel.id,
      platformPostId: parsed.data.post_id,
      platformCommentId: result.platformCommentId,
      author: `@${channel.username}`,
      text: parsed.data.text,
    });

    await dispatchWorkspaceWebhook({
      workspaceId: auth.ctx.workspaceId,
      event: "comment.received",
      data: {
        post_id: parsed.data.post_id,
        channel_id: channel.id,
        platform: channel.platform,
        comment_id: saved.id,
        platform_comment_id: result.platformCommentId,
        text: saved.text,
        status: "created",
        url: null,
      },
    });

    return auth.ctx.respondSuccess(
      {
        comment: saved,
        platform_response: result.rawResponse,
      },
      201
    );
  } catch (err) {
    return auth.ctx.respondError(
      "PLATFORM_COMMENT_ERROR",
      err instanceof Error ? err.message : "Failed to publish comment",
      502
    );
  }
}
