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

export const facebookAdapter: PlatformAdapter = {
  platform: "facebook",
  config: PLATFORM_LIMITS.facebook,

  getAuthUrl({ state, redirectUri }) {
    if (isMockMode() || !process.env.META_APP_ID) {
      return `${getAppBaseUrl()}/oauth/mock?platform=facebook&state=${encodeURIComponent(state)}`;
    }
    const params = new URLSearchParams({
      client_id: process.env.META_APP_ID,
      redirect_uri: redirectUri,
      state,
      scope:
        "pages_show_list,pages_read_engagement,pages_manage_posts,pages_manage_engagement,business_management",
      response_type: "code",
    });
    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  },

  async connect(params: ConnectParams): Promise<ConnectedAccountProfile[]> {
    if (isMockMode()) {
      const username = (params.mockInput?.username || "studio.page").replace(/^@/, "");
      const displayName = params.mockInput?.displayName || "Studio Facebook Page";
      const pageId = `fb_page_${Date.now().toString().slice(-8)}`;
      return [
        {
          platform: "facebook",
          platformUserId: pageId,
          username,
          displayName,
          profilePictureUrl: null,
          accessToken: `mock_fb_page_token_${Date.now()}`,
          refreshToken: `mock_fb_refresh_${Date.now()}`,
          expiresInSeconds: 60 * 60 * 24 * 60,
          metadata: {
            accountType: "page",
            pageId,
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
      throw new Error(tokenJson.error?.message || "Facebook OAuth token exchange failed");
    }

    const pagesRes = await fetch(
      `${META_GRAPH}/me/accounts?fields=id,name,username,access_token,picture{url}&access_token=${encodeURIComponent(
        tokenJson.access_token
      )}`
    );
    const pagesJson = (await pagesRes.json()) as {
      data?: Array<{
        id: string;
        name: string;
        username?: string;
        access_token: string;
        picture?: { data?: { url?: string } };
      }>;
    };

    const pages = pagesJson.data || [];
    if (pages.length === 0) {
      throw new Error("No Facebook Pages found on this Meta account.");
    }

    return pages.map((p) => ({
      platform: "facebook",
      platformUserId: p.id,
      username: p.username || p.name.toLowerCase().replace(/\s+/g, "."),
      displayName: p.name,
      profilePictureUrl: p.picture?.data?.url || null,
      accessToken: p.access_token,
      refreshToken: tokenJson.access_token!,
      expiresInSeconds: tokenJson.expires_in ?? 60 * 60 * 24 * 60,
      metadata: {
        accountType: "page",
        pageId: p.id,
        scheduleSlots: { days: [1, 2, 3, 4, 5], times: ["09:00", "13:00", "19:00"] },
      },
    }));
  },

  async refreshToken(refreshToken: string): Promise<TokenRefreshResult> {
    if (isMockMode()) {
      return {
        accessToken: `mock_fb_refreshed_${Date.now()}`,
        refreshToken: refreshToken || `mock_fb_refresh_${Date.now()}`,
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
      throw new Error(json.error?.message || "Failed to refresh Facebook Page token");
    }
    return {
      accessToken: json.access_token,
      refreshToken: json.access_token,
      expiresInSeconds: json.expires_in ?? 60 * 60 * 24 * 60,
    };
  },

  validatePost(input, channel) {
    return validateForPlatform("facebook", input, channel);
  },

  async publish(channel: DecryptedChannel, payload: PublishPayload): Promise<PublishResult> {
    const issues = this.validatePost(payload, channel).filter((i) => i.level === "error");
    if (issues.length > 0) {
      throw new Error(issues[0].message);
    }

    const opts = payload.platformOptions?.facebook;
    const effectiveType = resolveEffectiveContentType(
      "facebook",
      payload.contentType,
      payload.platformOptions
    );

    if (isMockMode()) {
      if (payload.caption.includes("[FAIL]")) {
        throw new Error("Simulated Meta Graph API error (triggered by [FAIL] marker).");
      }
      const postId = `${channel.platformUserId}_${Date.now()}`;
      return {
        platformPostId: postId,
        platformPostUrl: `https://facebook.com/${channel.username}/posts/${postId}`,
        rawResponse: {
          id: postId,
          mock: true,
          contentType: effectiveType,
          mediaCount: payload.mediaUrls.length,
          platformDetails: {
            linkUrl: opts?.link_url ?? null,
            callToAction: opts?.call_to_action ?? null,
            published: opts?.published ?? true,
          },
        },
      };
    }

    const pageId = channel.metadata.pageId || channel.platformUserId;
    const images = payload.mediaUrls.filter((m) => m.type === "image");
    const videos = payload.mediaUrls.filter((m) => m.type === "video");

    // For photo feed / carousel posts, upload unpublished media binaries first and attach via /feed
    // so images always render inline on the Facebook Page timeline without external crawler errors.
    if (images.length > 0 && videos.length === 0 && effectiveType !== "story") {
      const uploadedMediaIds: string[] = [];
      for (const [idx, img] of images.slice(0, 10).entries()) {
        let photoId: string | undefined;
        try {
          const dl = await fetch(img.url);
          if (dl.ok) {
            const buf = await dl.arrayBuffer();
            const contentType = dl.headers.get("content-type") || img.mimeType || "image/jpeg";
            const ext = contentType.includes("png")
              ? "png"
              : contentType.includes("webp")
                ? "webp"
                : "jpg";
            const form = new FormData();
            form.append(
              "source",
              new Blob([buf], { type: contentType.includes("jfif") ? "image/jpeg" : contentType }),
              `photo_${idx + 1}.${ext}`
            );
            form.append("published", "false");
            form.append("access_token", channel.accessToken);

            const upRes = await fetch(`${META_GRAPH}/${pageId}/photos`, {
              method: "POST",
              body: form,
            });
            const upJson = (await upRes.json()) as { id?: string; error?: { message: string } };
            if (!upRes.ok || !upJson.id) {
              throw new Error(upJson.error?.message || "Facebook binary photo upload failed");
            }
            photoId = upJson.id;
          }
        } catch (binErr) {
          // Fall back to URL-based unpublished upload if local/storage download failed
          const urlRes = await fetch(`${META_GRAPH}/${pageId}/photos`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url: img.url,
              published: false,
              access_token: channel.accessToken,
            }),
          });
          const urlJson = (await urlRes.json()) as { id?: string; error?: { message: string } };
          if (!urlRes.ok || !urlJson.id) {
            throw new Error(
              urlJson.error?.message ||
                (binErr instanceof Error ? binErr.message : "Facebook photo upload failed")
            );
          }
          photoId = urlJson.id;
        }
        if (photoId) uploadedMediaIds.push(photoId);
      }

      const feedBody: Record<string, unknown> = {
        message: payload.caption,
        attached_media: uploadedMediaIds.map((media_fbid) => ({ media_fbid })),
        access_token: channel.accessToken,
        ...(opts?.link_url ? { link: opts.link_url } : {}),
        ...(opts?.published !== undefined ? { published: opts.published } : {}),
      };

      const feedRes = await fetch(`${META_GRAPH}/${pageId}/feed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(feedBody),
      });
      const feedJson = (await feedRes.json()) as {
        id?: string;
        post_id?: string;
        error?: { message: string };
      };
      if (!feedRes.ok || (!feedJson.id && !feedJson.post_id)) {
        throw new Error(feedJson.error?.message || "Facebook feed publish with photos failed");
      }

      const id = feedJson.post_id || feedJson.id!;
      let permalink = `https://facebook.com/${id}`;
      try {
        const infoRes = await fetch(
          `${META_GRAPH}/${id}?fields=permalink_url&access_token=${encodeURIComponent(
            channel.accessToken
          )}`
        );
        if (infoRes.ok) {
          const infoJson = (await infoRes.json()) as { permalink_url?: string };
          if (infoJson.permalink_url) permalink = infoJson.permalink_url;
        }
      } catch {
        // Fall back to default Facebook post URL
      }

      return {
        platformPostId: id,
        platformPostUrl: permalink,
        rawResponse: {
          ...feedJson,
          uploadedMediaIds,
        } as unknown as Record<string, unknown>,
      };
    }

    const firstMedia = payload.mediaUrls[0];
    let endpoint = `${META_GRAPH}/${pageId}/feed`;
    const body: Record<string, unknown> = {
      message: payload.caption,
      access_token: channel.accessToken,
      ...(opts?.link_url ? { link: opts.link_url } : {}),
      ...(opts?.published !== undefined ? { published: opts.published } : {}),
    };

    if (firstMedia?.type === "image") {
      endpoint = `${META_GRAPH}/${pageId}/photos`;
      body.url = firstMedia.url;
      body.caption = payload.caption;
      delete body.message;
    } else if (firstMedia?.type === "video") {
      endpoint = `${META_GRAPH}/${pageId}/videos`;
      body.file_url = firstMedia.url;
      body.description = payload.caption;
      delete body.message;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as { id?: string; post_id?: string; error?: { message: string } };
    if (!res.ok || (!json.id && !json.post_id)) {
      throw new Error(json.error?.message || "Facebook publish failed");
    }
    const id = json.post_id || json.id!;
    let permalink = `https://facebook.com/${id}`;
    try {
      const infoRes = await fetch(
        `${META_GRAPH}/${id}?fields=permalink_url&access_token=${encodeURIComponent(
          channel.accessToken
        )}`
      );
      if (infoRes.ok) {
        const infoJson = (await infoRes.json()) as { permalink_url?: string };
        if (infoJson.permalink_url) permalink = infoJson.permalink_url;
      }
    } catch {
      // Fall back to default Facebook post URL if permalink fetch fails
    }

    return {
      platformPostId: id,
      platformPostUrl: permalink,
      rawResponse: json as unknown as Record<string, unknown>,
    };
  },

  async getPost(channel: DecryptedChannel, platformPostId: string): Promise<PlatformPostInfo> {
    if (isMockMode()) {
      return {
        platformPostId,
        url: `https://facebook.com/${channel.username}/posts/${platformPostId}`,
        status: "published",
        rawResponse: { id: platformPostId, mock: true },
      };
    }
    const res = await fetch(
      `${META_GRAPH}/${platformPostId}?fields=id,permalink_url&access_token=${encodeURIComponent(
        channel.accessToken
      )}`
    );
    const json = (await res.json()) as { id?: string; permalink_url?: string; error?: { message: string } };
    if (!res.ok) {
      throw new Error(json.error?.message || "Failed to fetch Facebook post");
    }
    return {
      platformPostId: json.id || platformPostId,
      url: json.permalink_url || `https://facebook.com/${platformPostId}`,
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
      const commentId = `fb_cmt_${Date.now()}`;
      return {
        platformCommentId: commentId,
        rawResponse: { id: commentId, postId: platformPostId, message: text, mock: true },
      };
    }
    const res = await fetch(`${META_GRAPH}/${platformPostId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, access_token: channel.accessToken }),
    });
    const json = (await res.json()) as { id?: string; error?: { message: string } };
    if (!res.ok || !json.id) {
      throw new Error(json.error?.message || "Failed to post Facebook comment");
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
      `${META_GRAPH}/${platformPostId}/comments?fields=id,from,message,created_time&access_token=${encodeURIComponent(
        channel.accessToken
      )}`
    );
    const json = (await res.json()) as {
      data?: Array<{ id: string; from?: { name?: string }; message: string; created_time: string }>;
    };
    return (json.data || []).map((c) => ({
      platformCommentId: c.id,
      platformPostId,
      author: c.from?.name || "Facebook User",
      text: c.message,
      createdAt: c.created_time,
    }));
  },
};
