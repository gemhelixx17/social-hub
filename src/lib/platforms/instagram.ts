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
const IG_GRAPH = "https://graph.instagram.com/v21.0";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function shouldUseDirectInstagramOAuth(mode?: string): boolean {
  if (mode === "facebook") return false;
  if (mode === "direct") return Boolean(process.env.INSTAGRAM_APP_ID);
  return Boolean(process.env.INSTAGRAM_APP_ID);
}

function isDirectInstagramChannel(
  channel: Pick<DecryptedChannel, "accessToken" | "metadata">
): boolean {
  return (
    channel.metadata.oauthProvider === "instagram_direct" ||
    channel.accessToken.startsWith("IG")
  );
}

function mapIgAccountType(
  raw?: string
): "business" | "creator" | "personal" {
  const upper = (raw || "").toUpperCase();
  if (upper === "BUSINESS") return "business";
  if (upper === "PERSONAL") return "personal";
  if (upper === "MEDIA_CREATOR" || upper === "CREATOR") return "creator";
  return "creator";
}

async function waitForInstagramContainerReady(
  graphBase: string,
  creationId: string,
  accessToken: string
): Promise<void> {
  const maxAttempts = 30;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(
      `${graphBase}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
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
  graphBase: string,
  targetUserNode: string,
  body: Record<string, unknown>
): Promise<string> {
  const res = await fetch(`${graphBase}/${targetUserNode}/media`, {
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

  getAuthUrl({ state, redirectUri, mode }) {
    if (isMockMode() || (!process.env.INSTAGRAM_APP_ID && !process.env.META_APP_ID)) {
      return `${getAppBaseUrl()}/oauth/mock?platform=instagram&state=${encodeURIComponent(state)}`;
    }
    if (shouldUseDirectInstagramOAuth(mode) && process.env.INSTAGRAM_APP_ID) {
      const params = new URLSearchParams({
        enable_fb_login: "0",
        force_authentication: "1",
        client_id: process.env.INSTAGRAM_APP_ID,
        redirect_uri: redirectUri,
        response_type: "code",
        scope:
          "instagram_business_basic,instagram_business_content_publish,instagram_business_manage_comments",
        state,
      });
      return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
    }
    const params = new URLSearchParams({
      client_id: process.env.META_APP_ID || "",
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
      const username = (params.mockInput?.username || "studio.ig").replace(/^@/, "");
      const displayName = params.mockInput?.displayName || "Studio Instagram";
      const igId = `ig_biz_${Date.now().toString().slice(-8)}`;
      const isLinked = Boolean(params.mockInput?.linkedFacebookPageId);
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
            accountType: params.mockInput?.accountType || "business",
            oauthProvider: isLinked ? "facebook_page" : "instagram_direct",
            igBusinessAccountId: igId,
            ...(params.mockInput?.linkedFacebookPageId
              ? { linkedFacebookPageId: params.mockInput.linkedFacebookPageId }
              : {}),
            ...(params.mockInput?.linkedFacebookPageName
              ? { linkedFacebookPageName: params.mockInput.linkedFacebookPageName }
              : {}),
            scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
          },
        },
      ];
    }

    const cleanCode = (params.code || "").replace(/#_$/, "");

    if (shouldUseDirectInstagramOAuth(params.mode)) {
      const appId = process.env.INSTAGRAM_APP_ID;
      const appSecret = process.env.INSTAGRAM_APP_SECRET;
      if (!appId || !appSecret) {
        throw new Error("INSTAGRAM_APP_ID or INSTAGRAM_APP_SECRET is missing in .env");
      }

      const tokenRes = await fetch("https://api.instagram.com/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: appId,
          client_secret: appSecret,
          grant_type: "authorization_code",
          redirect_uri: params.redirectUri,
          code: cleanCode,
        }),
      });
      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        user_id?: string | number;
        error_message?: string;
        error?: { message?: string };
        data?: Array<{ access_token?: string; user_id?: string | number }>;
      };

      const shortToken = tokenJson.access_token || tokenJson.data?.[0]?.access_token;
      const shortUserId = tokenJson.user_id ?? tokenJson.data?.[0]?.user_id;
      if (!tokenRes.ok || !shortToken) {
        throw new Error(
          tokenJson.error_message ||
            tokenJson.error?.message ||
            "Instagram Direct OAuth failed"
        );
      }

      const longUrl = new URL("https://graph.instagram.com/access_token");
      longUrl.searchParams.set("grant_type", "ig_exchange_token");
      longUrl.searchParams.set("client_secret", appSecret);
      longUrl.searchParams.set("access_token", shortToken);

      let finalToken = shortToken;
      let expiresInSeconds = 60 * 60 * 24 * 60;
      try {
        const longRes = await fetch(longUrl.toString());
        const longJson = (await longRes.json()) as {
          access_token?: string;
          expires_in?: number;
        };
        if (longRes.ok && longJson.access_token) {
          finalToken = longJson.access_token;
          if (longJson.expires_in) {
            expiresInSeconds = longJson.expires_in;
          }
        }
      } catch {
        // Keep short-lived token if long-lived exchange fails transiently
      }

      const profileRes = await fetch(
        `${IG_GRAPH}/me?fields=user_id,id,username,name,account_type,profile_picture_url&access_token=${encodeURIComponent(
          finalToken
        )}`
      );
      const profile = (await profileRes.json()) as {
        id?: string;
        user_id?: string;
        username?: string;
        name?: string;
        account_type?: string;
        profile_picture_url?: string;
        error?: { message?: string };
      };
      if (!profileRes.ok) {
        throw new Error(
          profile.error?.message || "Failed to fetch Instagram account profile"
        );
      }

      const resolvedId = String(profile.user_id || profile.id || shortUserId || `ig_${Date.now()}`);
      const igContainerId = String(profile.id || profile.user_id || shortUserId || resolvedId);

      return [
        {
          platform: "instagram",
          platformUserId: resolvedId,
          username: profile.username || "instagram_user",
          displayName: profile.name || profile.username || "Instagram Account",
          profilePictureUrl: profile.profile_picture_url || null,
          accessToken: finalToken,
          refreshToken: finalToken,
          expiresInSeconds,
          metadata: {
            accountType: mapIgAccountType(profile.account_type),
            oauthProvider: "instagram_direct",
            igBusinessAccountId: igContainerId,
            scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
          },
        },
      ];
    }

    const tokenUrl = new URL(`${META_GRAPH}/oauth/access_token`);
    tokenUrl.searchParams.set("client_id", process.env.META_APP_ID || "");
    tokenUrl.searchParams.set("client_secret", process.env.META_APP_SECRET || "");
    tokenUrl.searchParams.set("redirect_uri", params.redirectUri);
    tokenUrl.searchParams.set("code", cleanCode);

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
          oauthProvider: "facebook_page",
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

    if (
      refreshToken.startsWith("IG") ||
      (!process.env.META_APP_ID && Boolean(process.env.INSTAGRAM_APP_ID))
    ) {
      const url = new URL("https://graph.instagram.com/refresh_access_token");
      url.searchParams.set("grant_type", "ig_refresh_token");
      url.searchParams.set("access_token", refreshToken);

      const res = await fetch(url.toString());
      const json = (await res.json()) as {
        access_token?: string;
        expires_in?: number;
        error?: { message: string };
      };
      if (!res.ok || !json.access_token) {
        throw new Error(json.error?.message || "Failed to refresh Instagram token");
      }
      return {
        accessToken: json.access_token,
        refreshToken: json.access_token,
        expiresInSeconds: json.expires_in ?? 60 * 60 * 24 * 60,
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
        "Instagram API publishing requires a Professional (Business or Creator) Instagram account."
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

    const direct = isDirectInstagramChannel(channel);
    const graphBase = direct ? IG_GRAPH : META_GRAPH;
    const targetUserNode = direct
      ? "me"
      : channel.metadata.igBusinessAccountId || channel.platformUserId;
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
        const childId = await createInstagramContainer(graphBase, targetUserNode, childBody);
        await waitForInstagramContainerReady(graphBase, childId, channel.accessToken);
        childIds.push(childId);
      }

      parentCreationId = await createInstagramContainer(graphBase, targetUserNode, {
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

      parentCreationId = await createInstagramContainer(graphBase, targetUserNode, containerBody);
    }

    await waitForInstagramContainerReady(graphBase, parentCreationId, channel.accessToken);

    const publishRes = await fetch(`${graphBase}/${targetUserNode}/media_publish`, {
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
        `${graphBase}/${publishJson.id}?fields=permalink&access_token=${encodeURIComponent(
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
    const graphBase = isDirectInstagramChannel(channel) ? IG_GRAPH : META_GRAPH;
    const res = await fetch(
      `${graphBase}/${platformPostId}?fields=id,permalink&access_token=${encodeURIComponent(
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
    const graphBase = isDirectInstagramChannel(channel) ? IG_GRAPH : META_GRAPH;
    const res = await fetch(`${graphBase}/${platformPostId}/comments`, {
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
    const graphBase = isDirectInstagramChannel(channel) ? IG_GRAPH : META_GRAPH;
    const res = await fetch(
      `${graphBase}/${platformPostId}/comments?fields=id,username,text,timestamp&access_token=${encodeURIComponent(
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
