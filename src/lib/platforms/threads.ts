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

const THREADS_GRAPH = "https://graph.threads.net/v1.0";

export const threadsAdapter: PlatformAdapter = {
  platform: "threads",
  config: PLATFORM_LIMITS.threads,

  getAuthUrl({ state, redirectUri }) {
    if (isMockMode() || !process.env.THREADS_APP_ID) {
      return `${getAppBaseUrl()}/oauth/mock?platform=threads&state=${encodeURIComponent(state)}`;
    }
    const params = new URLSearchParams({
      client_id: process.env.THREADS_APP_ID,
      redirect_uri: redirectUri,
      state,
      scope: "threads_basic,threads_content_publish,threads_manage_replies,threads_read_replies",
      response_type: "code",
    });
    return `https://threads.net/oauth/authorize?${params.toString()}`;
  },

  async connect(params: ConnectParams): Promise<ConnectedAccountProfile[]> {
    if (isMockMode()) {
      const username = (params.mockInput?.username || "studio.threads").replace(/^@/, "");
      const displayName = params.mockInput?.displayName || "Studio Threads";
      const id = `th_user_${Date.now().toString().slice(-8)}`;
      return [
        {
          platform: "threads",
          platformUserId: id,
          username,
          displayName,
          profilePictureUrl: null,
          accessToken: `mock_threads_token_${Date.now()}`,
          refreshToken: `mock_threads_refresh_${Date.now()}`,
          expiresInSeconds: 60 * 60 * 24 * 60,
          metadata: {
            accountType: params.mockInput?.accountType || "creator",
            scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
          },
        },
      ];
    }

    const tokenRes = await fetch(`${THREADS_GRAPH}/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.THREADS_APP_ID || "",
        client_secret: process.env.THREADS_APP_SECRET || "",
        grant_type: "authorization_code",
        redirect_uri: params.redirectUri,
        code: params.code || "",
      }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string; user_id?: string; error_message?: string };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_message || "Threads OAuth failed");
    }

    const profileRes = await fetch(
      `${THREADS_GRAPH}/me?fields=id,username,name,threads_profile_picture_url&access_token=${encodeURIComponent(
        tokenJson.access_token
      )}`
    );
    const profile = (await profileRes.json()) as {
      id: string;
      username?: string;
      name?: string;
      threads_profile_picture_url?: string;
    };

    return [
      {
        platform: "threads",
        platformUserId: profile.id || tokenJson.user_id || `th_${Date.now()}`,
        username: profile.username || "threads_user",
        displayName: profile.name || profile.username || "Threads Account",
        profilePictureUrl: profile.threads_profile_picture_url || null,
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.access_token,
        expiresInSeconds: 60 * 60 * 24 * 60,
        metadata: {
          accountType: "creator",
          scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
        },
      },
    ];
  },

  async refreshToken(refreshToken: string): Promise<TokenRefreshResult> {
    if (isMockMode()) {
      return {
        accessToken: `mock_threads_refreshed_${Date.now()}`,
        refreshToken: refreshToken || `mock_threads_refresh_${Date.now()}`,
        expiresInSeconds: 60 * 60 * 24 * 60,
      };
    }

    const url = new URL(`${THREADS_GRAPH}/refresh_access_token`);
    url.searchParams.set("grant_type", "th_refresh_token");
    url.searchParams.set("access_token", refreshToken);
    const res = await fetch(url.toString());
    const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: { message: string } };
    if (!res.ok || !json.access_token) {
      throw new Error(json.error?.message || "Failed to refresh Threads token");
    }
    return {
      accessToken: json.access_token,
      refreshToken: json.access_token,
      expiresInSeconds: json.expires_in ?? 60 * 60 * 24 * 60,
    };
  },

  validatePost(input, channel) {
    return validateForPlatform("threads", input, channel);
  },

  async publish(channel: DecryptedChannel, payload: PublishPayload): Promise<PublishResult> {
    const issues = this.validatePost(payload, channel).filter((i) => i.level === "error");
    if (issues.length > 0) {
      throw new Error(issues[0].message);
    }

    const opts = payload.platformOptions?.threads;
    const effectiveType = resolveEffectiveContentType(
      "threads",
      payload.contentType,
      payload.platformOptions
    );
    const chainItems = effectiveType === "thread_chain" ? opts?.thread_items || [] : [];

    if (isMockMode()) {
      if (payload.caption.includes("[FAIL]")) {
        throw new Error("Simulated Threads API error (triggered by [FAIL]).");
      }
      const id = `th_post_${Date.now()}`;
      return {
        platformPostId: id,
        platformPostUrl: `https://threads.net/@${channel.username}/post/${id}`,
        rawResponse: {
          id,
          mock: true,
          contentType: effectiveType,
          mediaCount: payload.mediaUrls.length,
          platformDetails: {
            replyControl: opts?.reply_control ?? "everyone",
            topicTag: opts?.topic_tag ?? null,
            threadChainCount: chainItems.length + 1,
          },
        },
      };
    }

    const firstMedia = payload.mediaUrls[0];
    const containerParams: Record<string, string> = {
      text: payload.caption,
      media_type: firstMedia ? (firstMedia.type === "video" ? "VIDEO" : "IMAGE") : "TEXT",
      access_token: channel.accessToken,
      ...(opts?.reply_control ? { reply_control: opts.reply_control } : {}),
    };
    if (firstMedia?.type === "image") containerParams.image_url = firstMedia.url;
    if (firstMedia?.type === "video") containerParams.video_url = firstMedia.url;

    const createRes = await fetch(`${THREADS_GRAPH}/${channel.platformUserId}/threads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(containerParams),
    });
    const createJson = (await createRes.json()) as { id?: string; error?: { message: string } };
    if (!createRes.ok || !createJson.id) {
      throw new Error(createJson.error?.message || "Threads container creation failed");
    }

    const pubRes = await fetch(`${THREADS_GRAPH}/${channel.platformUserId}/threads_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creation_id: createJson.id, access_token: channel.accessToken }),
    });
    const pubJson = (await pubRes.json()) as { id?: string; error?: { message: string } };
    if (!pubRes.ok || !pubJson.id) {
      throw new Error(pubJson.error?.message || "Threads publish failed");
    }

    let lastReplyId = pubJson.id;
    for (const item of chainItems) {
      const replyRes = await this.comment(channel, lastReplyId, item.text);
      lastReplyId = replyRes.platformCommentId;
    }

    return {
      platformPostId: pubJson.id,
      platformPostUrl: `https://threads.net/@${channel.username}/post/${pubJson.id}`,
      rawResponse: {
        ...(pubJson as unknown as Record<string, unknown>),
        threadChainCount: chainItems.length + 1,
      },
    };
  },

  async getPost(channel: DecryptedChannel, platformPostId: string): Promise<PlatformPostInfo> {
    if (isMockMode()) {
      return {
        platformPostId,
        url: `https://threads.net/@${channel.username}/post/${platformPostId}`,
        status: "published",
        rawResponse: { id: platformPostId, mock: true },
      };
    }
    const res = await fetch(
      `${THREADS_GRAPH}/${platformPostId}?fields=id,permalink&access_token=${encodeURIComponent(
        channel.accessToken
      )}`
    );
    const json = (await res.json()) as { id?: string; permalink?: string };
    return {
      platformPostId: json.id || platformPostId,
      url: json.permalink || `https://threads.net/@${channel.username}/post/${platformPostId}`,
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
      const id = `th_reply_${Date.now()}`;
      return {
        platformCommentId: id,
        rawResponse: { id, replyTo: platformPostId, text, mock: true },
      };
    }
    const createRes = await fetch(`${THREADS_GRAPH}/${channel.platformUserId}/threads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        media_type: "TEXT",
        text,
        reply_to_id: platformPostId,
        access_token: channel.accessToken,
      }),
    });
    const createJson = (await createRes.json()) as { id?: string; error?: { message: string } };
    if (!createRes.ok || !createJson.id) {
      throw new Error(createJson.error?.message || "Threads reply creation failed");
    }
    const pubRes = await fetch(`${THREADS_GRAPH}/${channel.platformUserId}/threads_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creation_id: createJson.id, access_token: channel.accessToken }),
    });
    const pubJson = (await pubRes.json()) as { id?: string; error?: { message: string } };
    if (!pubRes.ok || !pubJson.id) {
      throw new Error(pubJson.error?.message || "Threads reply publish failed");
    }
    return { platformCommentId: pubJson.id, rawResponse: pubJson as unknown as Record<string, unknown> };
  },

  async listComments(
    channel: DecryptedChannel,
    platformPostId?: string
  ): Promise<PlatformCommentItem[]> {
    if (isMockMode() || !platformPostId) return [];
    const res = await fetch(
      `${THREADS_GRAPH}/${platformPostId}/replies?fields=id,username,text,timestamp&access_token=${encodeURIComponent(
        channel.accessToken
      )}`
    );
    const json = (await res.json()) as {
      data?: Array<{ id: string; username?: string; text: string; timestamp: string }>;
    };
    return (json.data || []).map((r) => ({
      platformCommentId: r.id,
      platformPostId,
      author: r.username ? `@${r.username}` : "Threads User",
      text: r.text,
      createdAt: r.timestamp,
    }));
  },
};
