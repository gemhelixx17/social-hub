import { getAppBaseUrl, isMockMode } from "@/lib/utils";
import { PLATFORM_LIMITS, resolveEffectiveContentType, validateForPlatform } from "./constraints";
import type {
  ConnectParams,
  ConnectedAccountProfile,
  DecryptedChannel,
  PlatformAdapter,
  PlatformCommentItem,
  PlatformCommentResult,
  PlatformPostInfo,
  PublishPayload,
  PublishResult,
  TokenRefreshResult,
} from "./types";

const META_GRAPH = "https://graph.facebook.com/v21.0";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForInstagramContainerReady(
  creationId: string,
  accessToken: string
): Promise<void> {
  const maxAttempts = 30;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(
      `${META_GRAPH}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const json = (await res.json()) as {
      status_code?: string;
      status?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(
        json.error?.message || "Failed to check Instagram media container status."
      );
    }

    const code = json.status_code;
    if (!code || code === "FINISHED" || code === "PUBLISHED") {
      return;
    }
    if (code === "ERROR" || code === "EXPIRED") {
      throw new Error(
        json.status || `Instagram media container processing failed (${code}).`
      );
    }

    await sleep(3000);
  }
  throw new Error("Timed out waiting for Instagram media container processing.");
}

async function createInstagramContainer(
  igUserId: string,
  body: Record<string, unknown>
): Promise<string> {
  const res = await fetch(`${META_GRAPH}/${igUserId}/media`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { id?: string; error?: { message: string } };
  if (!res.ok || !json.id) {
    throw new Error(json.error?.message || "Instagram media container creation failed");
  }
  return json.id;
}

export const instagramAdapter: PlatformAdapter = {
  platform: "instagram",
  config: PLATFORM_LIMITS.instagram,

  getAuthUrl({ state, redirectUri }) {
    if (isMockMode() || !process.env.META_APP_ID) {
      return `${getAppBaseUrl()}/oauth/mock?platform=instagram&state=${encodeURIComponent(state)}`;
    }
    const params = new URLSearchParams({
      client_id: process.env.META_APP_ID,
      redirect_uri: redirectUri,
      state,
      scope:
        "instagram_basic,instagram_content_publish,instagram_manage_comments,pages_show_list,pages_read_engagement,business_management",
      response_type: "code",
    });
    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  },

  async connect(params: ConnectParams): Promise<ConnectedAccountProfile[]> {
    if (isMockMode()) {
      if (!params.mockInput?.linkedFacebookPageId) {
        throw new Error(
          "Instagram Business account must be linked via an existing connected Facebook Page."
        );
      }
      const username = (params.mockInput.username || "studio.ig").replace(/^@/, "");
      const displayName = params.mockInput.displayName || "Studio Instagram";
      const igId = `ig_biz_${Date.now().toString().slice(-8)}`;
      return [
        {
          platform: "instagram",
          platformUserId: igId,
          username,
          displayName,
          profilePictureUrl: null,
          accessToken: `mock_ig_token_${Date.now()}`,
          refreshToken: `mock_ig_refresh_${Date.now()}`,
          expiresInSeconds: 60 * 60 * 24 * 60,
          metadata: {
            accountType: params.mockInput.accountType || "business",
            igBusinessAccountId: igId,
            linkedFacebookPageId: params.mockInput.linkedFacebookPageId,
            linkedFacebookPageName: params.mockInput.linkedFacebookPageName,
            scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
          },
        },
      ];
    }

    const tokenUrl = new URL(`${META_GRAPH}/oauth/access_token`);
    tokenUrl.searchParams.set("client_id", process.env.META_APP_ID || "");
    tokenUrl.searchParams.set("client_secret", process.env.META_APP_SECRET || "");
    tokenUrl.searchParams.set("redirect_uri", params.redirectUri);
    tokenUrl.searchParams.set("code", params.code || "");

    const tokenRes = await fetch(tokenUrl.toString());
    const tokenJson = (await tokenRes.json()) as { access_token?: string; expires_in?: number; error?: { message: string } };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error?.message || "Instagram Meta OAuth failed");
    }

    // Discover Instagram Business Accounts linked to user's Facebook Pages
    const pagesRes = await fetch(
      `${META_GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(
        tokenJson.access_token
      )}`
    );
    const pagesJson = (await pagesRes.json()) as {
      data?: Array<{
        id: string;
        name: string;
        access_token: string;
        instagram_business_account?: {
          id: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        };
      }>;
    };

    const linked = (pagesJson.data || []).filter((p) => p.instagram_business_account);
    if (linked.length === 0) {
      throw new Error(
        "No Instagram Business account linked to your Facebook Pages. Link Instagram to a Facebook Page in Meta Business Suite first."
      );
    }

    return linked.map((p) => {
      const ig = p.instagram_business_account!;
      return {
        platform: "instagram",
        platformUserId: ig.id,
        username: ig.username || p.name.toLowerCase().replace(/\s+/g, "_"),
        displayName: ig.name || p.name,
        profilePictureUrl: ig.profile_picture_url || null,
        accessToken: p.access_token,
        refreshToken: tokenJson.access_token!,
        expiresInSeconds: tokenJson.expires_in ?? 60 * 60 * 24 * 60,
        metadata: {
          accountType: "business",
          igBusinessAccountId: ig.id,
          linkedFacebookPageId: p.id,
          linkedFacebookPageName: p.name,
          scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
        },
      };
    });
  },

  async refreshToken(refreshToken: string): Promise<TokenRefreshResult> {
    if (isMockMode()) {
      return {
        accessToken: `mock_ig_refreshed_${Date.now()}`,
        refreshToken: refreshToken || `mock_ig_refresh_${Date.now()}`,
        expiresInSeconds: 60 * 60 * 24 * 60,
      };
    }

    const url = new URL(`${META_GRAPH}/oauth/access_token`);
    url.searchParams.set("grant_type", "fb_exchange_token");
    url.searchParams.set("client_id", process.env.META_APP_ID || "");
    url.searchParams.set("client_secret", process.env.META_APP_SECRET || "");
    url.searchParams.set("fb_exchange_token", refreshToken);

    const res = await fetch(url.toString());
    const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: { message: string } };
    if (!res.ok || !json.access_token) {
      throw new Error(json.error?.message || "Failed to refresh Instagram token");
    }
    return {
      accessToken: json.access_token,
      refreshToken: json.access_token,
      expiresInSeconds: json.expires_in ?? 60 * 60 * 24 * 60,
    };
  },

  validatePost(input, channel) {
    return validateForPlatform("instagram", input, channel);
  },

  async publish(channel: DecryptedChannel, payload: PublishPayload): Promise<PublishResult> {
    const issues = this.validatePost(payload, channel).filter((i) => i.level === "error");
    if (issues.length > 0) {
      throw new Error(issues[0].message);
    }
    if (channel.metadata.accountType === "personal") {
      throw new Error(
        "Instagram Graph API only supports Business or Creator accounts linked to a Facebook Page."
      );
    }

    const opts = payload.platformOptions?.instagram;
    const effectiveType = resolveEffectiveContentType(
      "instagram",
      payload.contentType,
      payload.platformOptions
    );

    if (isMockMode()) {
      if (payload.caption.includes("[FAIL]")) {
        throw new Error("Simulated Instagram Graph API publish error (triggered by [FAIL]).");
      }
      const id = `ig_media_${Date.now()}`;
      return {
        platformPostId: id,
        platformPostUrl:
          effectiveType === "reels"
            ? `https://instagram.com/reel/${id}`
            : `https://instagram.com/p/${id}`,
        rawResponse: {
          id,
          mock: true,
          contentType: effectiveType,
          linkedPageId: channel.metadata.linkedFacebookPageId,
          platformDetails: {
            shareToFeed: opts?.share_to_feed ?? true,
            coverUrl: opts?.cover_url ?? null,
            collaborators: opts?.collaborators ?? [],
            altText: opts?.alt_text ?? null,
          },
        },
      };
    }

    const igUserId = channel.metadata.igBusinessAccountId || channel.platformUserId;
    const isCarousel =
      effectiveType === "carousel" ||
      (effectiveType !== "story" && payload.mediaUrls.length > 1);

    let parentCreationId: string;

    if (isCarousel) {
      const childIds: string[] = [];
      for (const item of payload.mediaUrls.slice(0, 10)) {
        const childBody: Record<string, unknown> = {
          is_carousel_item: true,
          access_token: channel.accessToken,
        };
        if (item.type === "video") {
          childBody.media_type = "VIDEO";
          childBody.video_url = item.url;
        } else {
          childBody.image_url = item.url;
        }
        const childId = await createInstagramContainer(igUserId, childBody);
        await waitForInstagramContainerReady(childId, channel.accessToken);
        childIds.push(childId);
      }

      parentCreationId = await createInstagramContainer(igUserId, {
        media_type: "CAROUSEL",
        children: childIds.join(","),
        caption: payload.caption,
        access_token: channel.accessToken,
        ...(opts?.collaborators?.length ? { collaborators: opts.collaborators } : {}),
      });
    } else {
      const media = payload.mediaUrls[0];
      const containerBody: Record<string, unknown> = {
        caption: payload.caption,
        access_token: channel.accessToken,
      };
      if (effectiveType === "reels" || media.type === "video") {
        containerBody.media_type = effectiveType === "story" ? "STORIES" : "REELS";
        containerBody.video_url = media.url;
        if (opts?.share_to_feed !== undefined) containerBody.share_to_feed = opts.share_to_feed;
        if (opts?.cover_url) containerBody.cover_url = opts.cover_url;
        if (opts?.collaborators?.length) containerBody.collaborators = opts.collaborators;
      } else {
        if (effectiveType === "story") {
          containerBody.media_type = "STORIES";
        }
        containerBody.image_url = media.url;
        if (opts?.alt_text) containerBody.alt_text = opts.alt_text;
        if (opts?.collaborators?.length) containerBody.collaborators = opts.collaborators;
      }

      parentCreationId = await createInstagramContainer(igUserId, containerBody);
    }

    await waitForInstagramContainerReady(parentCreationId, channel.accessToken);

    const publishRes = await fetch(`${META_GRAPH}/${igUserId}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        creation_id: parentCreationId,
        access_token: channel.accessToken,
      }),
    });
    const publishJson = (await publishRes.json()) as { id?: string; error?: { message: string } };
    if (!publishRes.ok || !publishJson.id) {
      throw new Error(publishJson.error?.message || "Instagram media_publish failed");
    }

    let permalink =
      effectiveType === "reels"
        ? `https://instagram.com/reel/${publishJson.id}`
        : `https://instagram.com/p/${publishJson.id}`;
    try {
      const infoRes = await fetch(
        `${META_GRAPH}/${publishJson.id}?fields=permalink&access_token=${encodeURIComponent(
          channel.accessToken
        )}`
      );
      if (infoRes.ok) {
        const infoJson = (await infoRes.json()) as { permalink?: string };
        if (infoJson.permalink) permalink = infoJson.permalink;
      }
    } catch {
      // Fall back to default Instagram URL if permalink lookup fails
    }

    return {
      platformPostId: publishJson.id,
      platformPostUrl: permalink,
      rawResponse: publishJson as unknown as Record<string, unknown>,
    };
  },

  async getPost(channel: DecryptedChannel, platformPostId: string): Promise<PlatformPostInfo> {
    if (isMockMode()) {
      return {
        platformPostId,
        url: `https://instagram.com/p/${platformPostId}`,
        status: "published",
        rawResponse: { id: platformPostId, mock: true },
      };
    }
    const res = await fetch(
      `${META_GRAPH}/${platformPostId}?fields=id,permalink&access_token=${encodeURIComponent(
        channel.accessToken
      )}`
    );
    const json = (await res.json()) as { id?: string; permalink?: string; error?: { message: string } };
    if (!res.ok) {
      throw new Error(json.error?.message || "Failed to fetch Instagram post");
    }
    return {
      platformPostId: json.id || platformPostId,
      url: json.permalink || `https://instagram.com/p/${platformPostId}`,
      status: "published",
      rawResponse: json as unknown as Record<string, unknown>,
    };
  },

  async comment(
    channel: DecryptedChannel,
    platformPostId: string,
    text: string
  ): Promise<PlatformCommentResult> {
    if (isMockMode()) {
      const commentId = `ig_cmt_${Date.now()}`;
      return {
        platformCommentId: commentId,
        rawResponse: { id: commentId, mediaId: platformPostId, text, mock: true },
      };
    }
    const res = await fetch(`${META_GRAPH}/${platformPostId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, access_token: channel.accessToken }),
    });
    const json = (await res.json()) as { id?: string; error?: { message: string } };
    if (!res.ok || !json.id) {
      throw new Error(json.error?.message || "Instagram comment failed");
    }
    return { platformCommentId: json.id, rawResponse: json as unknown as Record<string, unknown> };
  },

  async listComments(
    channel: DecryptedChannel,
    platformPostId?: string
  ): Promise<PlatformCommentItem[]> {
    if (isMockMode() || !platformPostId) {
      return [];
    }
    const res = await fetch(
      `${META_GRAPH}/${platformPostId}/comments?fields=id,username,text,timestamp&access_token=${encodeURIComponent(
        channel.accessToken
      )}`
    );
    const json = (await res.json()) as {
      data?: Array<{ id: string; username?: string; text: string; timestamp: string }>;
    };
    return (json.data || []).map((c) => ({
      platformCommentId: c.id,
      platformPostId,
      author: c.username ? `@${c.username}` : "Instagram User",
      text: c.text,
      createdAt: c.timestamp,
    }));
  },
};
