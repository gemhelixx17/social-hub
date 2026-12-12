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

const TIKTOK_API = "https://open.tiktokapis.com/v2";

export const tiktokAdapter: PlatformAdapter = {
  platform: "tiktok",
  config: PLATFORM_LIMITS.tiktok,

  getAuthUrl({ state, redirectUri }) {
    if (isMockMode() || !process.env.TIKTOK_CLIENT_KEY) {
      return `${getAppBaseUrl()}/oauth/mock?platform=tiktok&state=${encodeURIComponent(state)}`;
    }
    const params = new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY,
      redirect_uri: redirectUri,
      state,
      response_type: "code",
      scope: "user.info.basic,video.publish,video.upload",
    });
    return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
  },

  async connect(params: ConnectParams): Promise<ConnectedAccountProfile[]> {
    if (isMockMode()) {
      const username = (params.mockInput?.username || "studio.tiktok").replace(/^@/, "");
      const displayName = params.mockInput?.displayName || "Studio TikTok";
      const id = `tt_biz_${Date.now().toString().slice(-8)}`;
      return [
        {
          platform: "tiktok",
          platformUserId: id,
          username,
          displayName,
          profilePictureUrl: null,
          accessToken: `mock_tiktok_token_${Date.now()}`,
          refreshToken: `mock_tiktok_refresh_${Date.now()}`,
          expiresInSeconds: 86400,
          metadata: {
            accountType: params.mockInput?.accountType || "business",
            scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
          },
        },
      ];
    }

    const tokenRes = await fetch(`${TIKTOK_API}/oauth/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY || "",
        client_secret: process.env.TIKTOK_CLIENT_SECRET || "",
        code: params.code || "",
        grant_type: "authorization_code",
        redirect_uri: params.redirectUri,
      }),
    });
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      open_id?: string;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || "TikTok OAuth failed");
    }

    const userRes = await fetch(
      `${TIKTOK_API}/user/info/?fields=open_id,display_name,avatar_url,username`,
      {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      }
    );
    const userJson = (await userRes.json()) as {
      data?: {
        user?: { open_id?: string; display_name?: string; avatar_url?: string; username?: string };
      };
    };
    const u = userJson.data?.user;

    return [
      {
        platform: "tiktok",
        platformUserId: u?.open_id || tokenJson.open_id || `tt_${Date.now()}`,
        username: u?.username || "tiktok_business",
        displayName: u?.display_name || "TikTok Business",
        profilePictureUrl: u?.avatar_url || null,
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token || null,
        expiresInSeconds: tokenJson.expires_in ?? 86400,
        metadata: {
          accountType: "business",
          scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
        },
      },
    ];
  },

  async refreshToken(refreshToken: string): Promise<TokenRefreshResult> {
    if (isMockMode()) {
      return {
        accessToken: `mock_tiktok_refreshed_${Date.now()}`,
        refreshToken: refreshToken || `mock_tiktok_refresh_${Date.now()}`,
        expiresInSeconds: 86400,
      };
    }

    const res = await fetch(`${TIKTOK_API}/oauth/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY || "",
        client_secret: process.env.TIKTOK_CLIENT_SECRET || "",
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });
    const json = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!res.ok || !json.access_token) {
      throw new Error(json.error_description || "TikTok token refresh failed");
    }
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token || refreshToken,
      expiresInSeconds: json.expires_in ?? 86400,
    };
  },

  validatePost(input, channel) {
    return validateForPlatform("tiktok", input, channel);
  },

  async publish(channel: DecryptedChannel, payload: PublishPayload): Promise<PublishResult> {
    const issues = this.validatePost(payload, channel).filter((i) => i.level === "error");
    if (issues.length > 0) {
      throw new Error(issues[0].message);
    }
    if (channel.metadata.accountType === "personal") {
      throw new Error("TikTok Content Posting API requires a TikTok Business account.");
    }

    const opts = payload.platformOptions?.tiktok;
    const effectiveType = resolveEffectiveContentType(
      "tiktok",
      payload.contentType,
      payload.platformOptions
    );

    if (isMockMode()) {
      if (payload.caption.includes("[FAIL]")) {
        throw new Error("Simulated TikTok Content Posting API error (triggered by [FAIL]).");
      }
      const id = `tt_${effectiveType}_${Date.now()}`;
      return {
        platformPostId: id,
        platformPostUrl: `https://tiktok.com/@${channel.username}/video/${id}`,
        rawResponse: {
          publish_id: id,
          mock: true,
          contentType: effectiveType,
          privacy_level: opts?.privacy_level ?? "PUBLIC_TO_EVERYONE",
          platformDetails: {
            disableComment: opts?.disable_comment ?? false,
            disableDuet: opts?.disable_duet ?? false,
            disableStitch: opts?.disable_stitch ?? false,
            isAigc: opts?.is_aigc ?? false,
          },
        },
      };
    }

    const video = payload.mediaUrls.find((m) => m.type === "video");
    const images = payload.mediaUrls.filter((m) => m.type === "image");
    if (effectiveType !== "photo" && !video) {
      throw new Error("TikTok requires a video URL.");
    }

    const endpoint =
      effectiveType === "photo"
        ? `${TIKTOK_API}/post/publish/content/init/`
        : `${TIKTOK_API}/post/publish/video/init/`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${channel.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        post_info: {
          title: payload.caption.slice(0, 2200),
          privacy_level: opts?.privacy_level ?? "PUBLIC_TO_EVERYONE",
          disable_comment: opts?.disable_comment ?? false,
          disable_duet: opts?.disable_duet ?? false,
          disable_stitch: opts?.disable_stitch ?? false,
          is_aigc: opts?.is_aigc ?? false,
        },
        source_info:
          effectiveType === "photo"
            ? { source: "PULL_FROM_URL", photo_images: images.map((i) => i.url) }
            : { source: "PULL_FROM_URL", video_url: video!.url },
      }),
    });
    const json = (await res.json()) as {
      data?: { publish_id?: string };
      error?: { message?: string };
    };
    if (!res.ok || !json.data?.publish_id) {
      throw new Error(json.error?.message || "TikTok publish init failed");
    }

    const publishId = json.data.publish_id;
    return {
      platformPostId: publishId,
      platformPostUrl: `https://tiktok.com/@${channel.username}/video/${publishId}`,
      rawResponse: json as unknown as Record<string, unknown>,
    };
  },

  async getPost(channel: DecryptedChannel, platformPostId: string): Promise<PlatformPostInfo> {
    return {
      platformPostId,
      url: `https://tiktok.com/@${channel.username}/video/${platformPostId}`,
      status: "published",
      rawResponse: { publish_id: platformPostId, mock: isMockMode() },
    };
  },

  async comment(
    _channel: DecryptedChannel,
    platformPostId: string,
    text: string
  ): Promise<PlatformCommentResult> {
    if (isMockMode()) {
      const id = `tt_cmt_${Date.now()}`;
      return {
        platformCommentId: id,
        rawResponse: { id, videoId: platformPostId, text, mock: true },
      };
    }
    throw new Error(
      "TikTok official Content Posting API does not currently allow third-party automated comment creation."
    );
  },

  async listComments(): Promise<PlatformCommentItem[]> {
    return [];
  },
};
