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

const YT_API = "https://www.googleapis.com/youtube/v3";
const YT_UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos";

export const youtubeAdapter: PlatformAdapter = {
  platform: "youtube",
  config: PLATFORM_LIMITS.youtube,

  getAuthUrl({ state, redirectUri }) {
    if (isMockMode() || !process.env.GOOGLE_CLIENT_ID) {
      return `${getAppBaseUrl()}/oauth/mock?platform=youtube&state=${encodeURIComponent(state)}`;
    }
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      state,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      scope:
        "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/youtube.readonly",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  },

  async connect(params: ConnectParams): Promise<ConnectedAccountProfile[]> {
    if (isMockMode()) {
      const username = (params.mockInput?.username || "StudioTV").replace(/^@/, "");
      const displayName = params.mockInput?.displayName || "Studio YouTube";
      const channelId = `UC_mock_${Date.now().toString().slice(-8)}`;
      return [
        {
          platform: "youtube",
          platformUserId: channelId,
          username,
          displayName,
          profilePictureUrl: null,
          accessToken: `mock_yt_token_${Date.now()}`,
          refreshToken: `mock_yt_refresh_${Date.now()}`,
          expiresInSeconds: 3600,
          metadata: {
            accountType: "channel",
            scheduleSlots: { days: [1, 3, 5], times: ["13:00", "19:00"] },
          },
        },
      ];
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: params.code || "",
        client_id: process.env.GOOGLE_CLIENT_ID || "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
        redirect_uri: params.redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || "Google OAuth token exchange failed");
    }

    const chRes = await fetch(`${YT_API}/channels?part=snippet&mine=true`, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const chJson = (await chRes.json()) as {
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          customUrl?: string;
          thumbnails?: { default?: { url?: string } };
        };
      }>;
    };
    const items = chJson.items || [];
    if (items.length === 0) {
      throw new Error("No YouTube channel found for this Google account.");
    }

    return items.map((ch) => ({
      platform: "youtube",
      platformUserId: ch.id,
      username: (ch.snippet?.customUrl || ch.id).replace(/^@/, ""),
      displayName: ch.snippet?.title || "YouTube Channel",
      profilePictureUrl: ch.snippet?.thumbnails?.default?.url || null,
      accessToken: tokenJson.access_token!,
      refreshToken: tokenJson.refresh_token || null,
      expiresInSeconds: tokenJson.expires_in ?? 3600,
      metadata: {
        accountType: "channel",
        scheduleSlots: { days: [1, 3, 5], times: ["13:00", "19:00"] },
      },
    }));
  },

  async refreshToken(refreshToken: string): Promise<TokenRefreshResult> {
    if (isMockMode()) {
      return {
        accessToken: `mock_yt_refreshed_${Date.now()}`,
        refreshToken: refreshToken || `mock_yt_refresh_${Date.now()}`,
        expiresInSeconds: 3600,
      };
    }

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID || "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    const json = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
    if (!res.ok || !json.access_token) {
      throw new Error(json.error_description || "YouTube token refresh failed");
    }
    return {
      accessToken: json.access_token,
      refreshToken,
      expiresInSeconds: json.expires_in ?? 3600,
    };
  },

  validatePost(input, channel) {
    return validateForPlatform("youtube", input, channel);
  },

  async publish(channel: DecryptedChannel, payload: PublishPayload): Promise<PublishResult> {
    const issues = this.validatePost(payload, channel).filter((i) => i.level === "error");
    if (issues.length > 0) {
      throw new Error(issues[0].message);
    }

    const opts = payload.platformOptions?.youtube;
    const effectiveType = resolveEffectiveContentType(
      "youtube",
      payload.contentType,
      payload.platformOptions
    );
    const title =
      opts?.title?.trim() ||
      payload.title?.trim() ||
      payload.caption.split("\n")[0]?.slice(0, 95) ||
      "New Video";

    if (isMockMode()) {
      if (payload.caption.includes("[FAIL]")) {
        throw new Error("Simulated YouTube Data API v3 upload error (triggered by [FAIL]).");
      }
      const videoId = `yt_${Date.now().toString(36)}`;
      const isShort = effectiveType === "shorts";
      return {
        platformPostId: videoId,
        platformPostUrl: isShort
          ? `https://youtube.com/shorts/${videoId}`
          : `https://youtube.com/watch?v=${videoId}`,
        rawResponse: {
          id: videoId,
          mock: true,
          uploadProtocol: "resumable",
          contentType: effectiveType,
          platformDetails: {
            title: isShort && !title.includes("#Shorts") ? `${title} #Shorts` : title,
            privacyStatus: opts?.privacy_status ?? "public",
            tags: opts?.tags ?? [],
            madeForKids: opts?.made_for_kids ?? false,
            thumbnailUrl: opts?.thumbnail_url ?? null,
          },
        },
      };
    }

    const videoMedia = payload.mediaUrls.find((m) => m.type === "video");
    if (!videoMedia) {
      throw new Error("YouTube requires a video file.");
    }

    // Step 1: Initiate YouTube Data API v3 resumable upload session
    const initRes = await fetch(`${YT_UPLOAD}?uploadType=resumable&part=snippet,status`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${channel.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": videoMedia.mimeType || "video/mp4",
      },
      body: JSON.stringify({
        snippet: {
          title: effectiveType === "shorts" && !title.includes("#Shorts") ? `${title} #Shorts` : title,
          description: payload.caption,
          tags: opts?.tags,
          categoryId: opts?.category_id || "22",
        },
        status: {
          privacyStatus: opts?.privacy_status || "public",
          selfDeclaredMadeForKids: opts?.made_for_kids ?? false,
        },
      }),
    });

    const uploadLocation = initRes.headers.get("location");
    if (!initRes.ok || !uploadLocation) {
      const errText = await initRes.text();
      throw new Error(`YouTube resumable upload init failed: ${errText}`);
    }

    // Step 2: Stream video bytes from source URL to resumable upload session URL
    const sourceRes = await fetch(videoMedia.url);
    if (!sourceRes.ok) {
      throw new Error("Unable to fetch source video for YouTube upload");
    }
    const videoBuffer = await sourceRes.arrayBuffer();

    const putRes = await fetch(uploadLocation, {
      method: "PUT",
      headers: {
        "Content-Type": videoMedia.mimeType || "video/mp4",
        "Content-Length": String(videoBuffer.byteLength),
      },
      body: videoBuffer,
    });
    const putJson = (await putRes.json()) as { id?: string; error?: { message: string } };
    if (!putRes.ok || !putJson.id) {
      throw new Error(putJson.error?.message || "YouTube resumable video upload failed");
    }

    return {
      platformPostId: putJson.id,
      platformPostUrl:
        payload.contentType === "shorts"
          ? `https://youtube.com/shorts/${putJson.id}`
          : `https://youtube.com/watch?v=${putJson.id}`,
      rawResponse: putJson as unknown as Record<string, unknown>,
    };
  },

  async getPost(_channel: DecryptedChannel, platformPostId: string): Promise<PlatformPostInfo> {
    if (isMockMode()) {
      return {
        platformPostId,
        url: `https://youtube.com/watch?v=${platformPostId}`,
        status: "published",
        rawResponse: { id: platformPostId, mock: true },
      };
    }
    const res = await fetch(`${YT_API}/videos?part=status&id=${encodeURIComponent(platformPostId)}`);
    const json = (await res.json()) as Record<string, unknown>;
    return {
      platformPostId,
      url: `https://youtube.com/watch?v=${platformPostId}`,
      status: "published",
      rawResponse: json,
    };
  },

  async comment(
    channel: DecryptedChannel,
    platformPostId: string,
    text: string
  ): Promise<PlatformCommentResult> {
    if (isMockMode()) {
      const id = `yt_cmt_${Date.now()}`;
      return {
        platformCommentId: id,
        rawResponse: { id, videoId: platformPostId, text, mock: true },
      };
    }
    const res = await fetch(`${YT_API}/commentThreads?part=snippet`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${channel.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        snippet: {
          videoId: platformPostId,
          topLevelComment: {
            snippet: { textOriginal: text },
          },
        },
      }),
    });
    const json = (await res.json()) as { id?: string; error?: { message: string } };
    if (!res.ok || !json.id) {
      throw new Error(json.error?.message || "YouTube comment failed");
    }
    return { platformCommentId: json.id, rawResponse: json as unknown as Record<string, unknown> };
  },

  async listComments(
    channel: DecryptedChannel,
    platformPostId?: string
  ): Promise<PlatformCommentItem[]> {
    if (isMockMode() || !platformPostId) return [];
    const res = await fetch(
      `${YT_API}/commentThreads?part=snippet&videoId=${encodeURIComponent(platformPostId)}`,
      { headers: { Authorization: `Bearer ${channel.accessToken}` } }
    );
    const json = (await res.json()) as {
      items?: Array<{
        id: string;
        snippet: {
          topLevelComment: {
            snippet: {
              authorDisplayName: string;
              textDisplay: string;
              publishedAt: string;
            };
          };
        };
      }>;
    };
    return (json.items || []).map((item) => ({
      platformCommentId: item.id,
      platformPostId,
      author: item.snippet.topLevelComment.snippet.authorDisplayName,
      text: item.snippet.topLevelComment.snippet.textDisplay,
      createdAt: item.snippet.topLevelComment.snippet.publishedAt,
    }));
  },
};
