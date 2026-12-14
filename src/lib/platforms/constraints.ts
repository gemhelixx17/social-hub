import type {
  ChannelRecord,
  ContentType,
  Platform,
  PlatformActionScope,
  PlatformOptionsMap,
} from "@/lib/db/types";
import type {
  PlatformLimitsConfig,
  PlatformValidationInput,
  ValidationIssue,
} from "./types";

export const PLATFORM_LIMITS: Record<Platform, PlatformLimitsConfig> = {
  instagram: {
    platform: "instagram",
    displayName: "Instagram",
    supportedContentTypes: ["feed", "carousel", "reels", "story"],
    maxCaptionLength: 2200,
    mediaRequired: true,
    requiresVideoOnly: false,
    maxImages: 10,
    maxVideoSizeMb: 300,
    maxVideoDurationSeconds: 90,
    supportsFirstComment: true,
    requiresBusinessOrCreator: true,
    requiresLinkedFacebookPage: false,
    supportsTokenRefresh: true,
    oauthNote:
      "Connect Instagram Business / Creator directly with Instagram Login (no Facebook Page needed), or via a linked Facebook Page.",
  },
  facebook: {
    platform: "facebook",
    displayName: "Facebook Page",
    supportedContentTypes: ["post", "carousel", "reels", "story", "link"],
    maxCaptionLength: 63206,
    mediaRequired: false,
    requiresVideoOnly: false,
    maxImages: 10,
    maxVideoSizeMb: 500,
    maxVideoDurationSeconds: 14400,
    supportsFirstComment: true,
    requiresBusinessOrCreator: false,
    requiresLinkedFacebookPage: false,
    supportsTokenRefresh: true,
    oauthNote: "Connect a Facebook Page first to enable Instagram Business linking.",
  },
  threads: {
    platform: "threads",
    displayName: "Threads",
    supportedContentTypes: ["text", "post", "carousel", "thread_chain"],
    maxCaptionLength: 500,
    mediaRequired: false,
    requiresVideoOnly: false,
    maxImages: 10,
    maxVideoSizeMb: 500,
    maxVideoDurationSeconds: 300,
    supportsFirstComment: false,
    requiresBusinessOrCreator: false,
    requiresLinkedFacebookPage: false,
    supportsTokenRefresh: true,
    oauthNote: "Uses Meta Threads Graph API with text, image, video, carousel, and thread chains.",
  },
  youtube: {
    platform: "youtube",
    displayName: "YouTube",
    supportedContentTypes: ["shorts", "video"],
    maxCaptionLength: 5000,
    mediaRequired: true,
    requiresVideoOnly: true,
    maxImages: 0,
    maxVideoSizeMb: 500,
    maxVideoDurationSeconds: 43200,
    supportsFirstComment: false,
    requiresBusinessOrCreator: false,
    requiresLinkedFacebookPage: false,
    supportsTokenRefresh: true,
    oauthNote: "YouTube Data API v3 resumable upload for Shorts (<=60s) and Long-form Video.",
  },
  tiktok: {
    platform: "tiktok",
    displayName: "TikTok",
    supportedContentTypes: ["video", "shorts", "photo"],
    maxCaptionLength: 2200,
    mediaRequired: true,
    requiresVideoOnly: false,
    maxImages: 35,
    maxVideoSizeMb: 500,
    maxVideoDurationSeconds: 600,
    supportsFirstComment: false,
    requiresBusinessOrCreator: true,
    requiresLinkedFacebookPage: false,
    supportsTokenRefresh: true,
    oauthNote: "Requires a TikTok Business account via TikTok Content Posting API.",
  },
};

export interface PlatformOptionFieldSpec {
  field: string;
  type: "string" | "boolean" | "string[]" | "enum" | "number" | "thread_items";
  description: string;
  enumValues?: string[];
}

export interface PlatformCapabilitySpec {
  platform: Platform;
  displayName: string;
  supportedContentTypes: ContentType[];
  actionScopes: PlatformActionScope[];
  limits: {
    maxCaptionLength: number;
    mediaRequired: boolean;
    maxImages: number;
    maxVideoSizeMb: number;
    maxVideoDurationSeconds: number;
    supportsFirstComment: boolean;
  };
  optionsSchema: PlatformOptionFieldSpec[];
}

export const PLATFORM_CAPABILITIES: Record<Platform, PlatformCapabilitySpec> = {
  instagram: {
    platform: "instagram",
    displayName: "Instagram",
    supportedContentTypes: ["feed", "carousel", "reels", "story"],
    actionScopes: [
      "instagram:*",
      "instagram:feed",
      "instagram:carousel",
      "instagram:reels",
      "instagram:story",
    ],
    limits: {
      maxCaptionLength: 2200,
      mediaRequired: true,
      maxImages: 10,
      maxVideoSizeMb: 300,
      maxVideoDurationSeconds: 90,
      supportsFirstComment: true,
    },
    optionsSchema: [
      {
        field: "content_type",
        type: "enum",
        enumValues: ["feed", "carousel", "reels", "story"],
        description: "Instagram publishing format",
      },
      { field: "share_to_feed", type: "boolean", description: "Also display Reels on profile grid" },
      { field: "cover_url", type: "string", description: "Custom Reels cover image URL" },
      { field: "collaborators", type: "string[]", description: "Collaborator Instagram handles" },
      { field: "alt_text", type: "string", description: "Accessibility alt text for images" },
      { field: "first_comment", type: "string", description: "Instagram-specific first comment" },
    ],
  },
  facebook: {
    platform: "facebook",
    displayName: "Facebook Page",
    supportedContentTypes: ["post", "carousel", "reels", "story", "link"],
    actionScopes: [
      "facebook:*",
      "facebook:post",
      "facebook:carousel",
      "facebook:reels",
      "facebook:story",
      "facebook:link",
    ],
    limits: {
      maxCaptionLength: 63206,
      mediaRequired: false,
      maxImages: 10,
      maxVideoSizeMb: 500,
      maxVideoDurationSeconds: 14400,
      supportsFirstComment: true,
    },
    optionsSchema: [
      {
        field: "content_type",
        type: "enum",
        enumValues: ["post", "carousel", "reels", "story", "link"],
        description: "Facebook Page post format",
      },
      { field: "link_url", type: "string", description: "Attached link preview URL" },
      {
        field: "call_to_action",
        type: "enum",
        enumValues: ["LEARN_MORE", "SHOP_NOW", "SIGN_UP", "WATCH_MORE", "CONTACT_US"],
        description: "Optional Page CTA button",
      },
      { field: "published", type: "boolean", description: "False to create unpublished Page post" },
      { field: "first_comment", type: "string", description: "Facebook-specific first comment" },
    ],
  },
  threads: {
    platform: "threads",
    displayName: "Threads",
    supportedContentTypes: ["text", "post", "carousel", "thread_chain"],
    actionScopes: [
      "threads:*",
      "threads:text",
      "threads:post",
      "threads:carousel",
      "threads:chain",
    ],
    limits: {
      maxCaptionLength: 500,
      mediaRequired: false,
      maxImages: 10,
      maxVideoSizeMb: 500,
      maxVideoDurationSeconds: 300,
      supportsFirstComment: false,
    },
    optionsSchema: [
      {
        field: "content_type",
        type: "enum",
        enumValues: ["text", "post", "carousel", "thread_chain"],
        description: "Threads format (use thread_chain for multi-post threads)",
      },
      {
        field: "reply_control",
        type: "enum",
        enumValues: ["everyone", "accounts_you_follow", "mentioned_only"],
        description: "Who can reply to this thread",
      },
      { field: "topic_tag", type: "string", description: "Optional Threads topic tag" },
      {
        field: "thread_items",
        type: "thread_items",
        description: "Follow-up posts [{ text, media_urls }] for thread_chain",
      },
    ],
  },
  youtube: {
    platform: "youtube",
    displayName: "YouTube",
    supportedContentTypes: ["shorts", "video"],
    actionScopes: ["youtube:*", "youtube:shorts", "youtube:video"],
    limits: {
      maxCaptionLength: 5000,
      mediaRequired: true,
      maxImages: 0,
      maxVideoSizeMb: 500,
      maxVideoDurationSeconds: 43200,
      supportsFirstComment: false,
    },
    optionsSchema: [
      {
        field: "content_type",
        type: "enum",
        enumValues: ["shorts", "video"],
        description: "YouTube Shorts (<=60s) or Long-form Video",
      },
      { field: "title", type: "string", description: "Video title (max 100 chars)" },
      {
        field: "privacy_status",
        type: "enum",
        enumValues: ["public", "unlisted", "private"],
        description: "Video visibility status",
      },
      { field: "tags", type: "string[]", description: "Video SEO tags" },
      { field: "thumbnail_url", type: "string", description: "Custom thumbnail image URL" },
      { field: "playlist_id", type: "string", description: "Optional playlist ID" },
      { field: "made_for_kids", type: "boolean", description: "COPPA made-for-kids flag" },
    ],
  },
  tiktok: {
    platform: "tiktok",
    displayName: "TikTok",
    supportedContentTypes: ["video", "shorts", "photo"],
    actionScopes: ["tiktok:*", "tiktok:video", "tiktok:photo"],
    limits: {
      maxCaptionLength: 2200,
      mediaRequired: true,
      maxImages: 35,
      maxVideoSizeMb: 500,
      maxVideoDurationSeconds: 600,
      supportsFirstComment: false,
    },
    optionsSchema: [
      {
        field: "content_type",
        type: "enum",
        enumValues: ["video", "shorts", "photo"],
        description: "TikTok video or photo carousel",
      },
      {
        field: "privacy_level",
        type: "enum",
        enumValues: [
          "PUBLIC_TO_EVERYONE",
          "MUTUAL_FOLLOW_FRIENDS",
          "FOLLOWER_OF_CREATOR",
          "SELF_ONLY",
        ],
        description: "TikTok video visibility level",
      },
      { field: "disable_comment", type: "boolean", description: "Disable comments" },
      { field: "disable_duet", type: "boolean", description: "Disable Duet" },
      { field: "disable_stitch", type: "boolean", description: "Disable Stitch" },
      { field: "is_aigc", type: "boolean", description: "Label post as AI-generated content" },
    ],
  },
};

export function resolveEffectiveContentType(
  platform: Platform,
  baseContentType: ContentType,
  platformOptions?: PlatformOptionsMap
): ContentType {
  const override = platformOptions?.[platform]?.content_type as ContentType | undefined;
  const raw = override || baseContentType || "post";
  if (platform === "instagram" && raw === "post") return "feed";
  if (platform === "tiktok" && raw === "shorts") return "video";
  return raw;
}

export function normalizeScopeContentType(platform: Platform, contentType: ContentType): string {
  if (platform === "instagram" && (contentType === "post" || contentType === "image")) {
    return "feed";
  }
  if (platform === "threads" && contentType === "thread_chain") {
    return "chain";
  }
  if (platform === "tiktok" && contentType === "shorts") {
    return "video";
  }
  return contentType;
}

export function validateForPlatform(
  platform: Platform,
  input: PlatformValidationInput,
  channel?: Pick<ChannelRecord, "id" | "platform" | "status" | "metadata">
): ValidationIssue[] {
  const cfg = PLATFORM_LIMITS[platform];
  const issues: ValidationIssue[] = [];
  const channelId = channel?.id;
  const effectiveType = resolveEffectiveContentType(
    platform,
    input.contentType,
    input.platformOptions
  );

  if (channel && channel.status !== "connected") {
    issues.push({
      level: "error",
      code: "CHANNEL_DISCONNECTED",
      message: `${cfg.displayName} token is ${channel.status}. Reconnect channel before publishing.`,
      platform,
      channelId,
    });
  }

  if (cfg.requiresBusinessOrCreator && channel?.metadata?.accountType === "personal") {
    issues.push({
      level: "warning",
      code: "ACCOUNT_NOT_BUSINESS",
      message: `${cfg.displayName} API publishing requires a Business or Creator account (currently Personal).`,
      platform,
      channelId,
    });
  }

  if (input.caption.length > cfg.maxCaptionLength) {
    issues.push({
      level: "error",
      code: "CAPTION_TOO_LONG",
      message: `${cfg.displayName} caption exceeds ${cfg.maxCaptionLength} characters (${input.caption.length}).`,
      platform,
      channelId,
    });
  }

  const images = input.mediaUrls.filter((m) => m.type === "image");
  const videos = input.mediaUrls.filter((m) => m.type === "video");

  if (cfg.mediaRequired && input.mediaUrls.length === 0) {
    issues.push({
      level: "error",
      code: "MEDIA_REQUIRED",
      message: `${cfg.displayName} requires media before publishing.`,
      platform,
      channelId,
    });
  }

  if (
    !cfg.mediaRequired &&
    (effectiveType === "reels" || effectiveType === "story") &&
    input.mediaUrls.length === 0
  ) {
    issues.push({
      level: "error",
      code: "REELS_MEDIA_REQUIRED",
      message: `${cfg.displayName} ${effectiveType} requires at least 1 media file.`,
      platform,
      channelId,
    });
  }

  if (platform === "instagram" && effectiveType === "carousel" && input.mediaUrls.length < 2) {
    issues.push({
      level: "error",
      code: "CAROUSEL_MIN_MEDIA",
      message: "Instagram Carousel requires at least 2 images or videos.",
      platform,
      channelId,
    });
  }

  if (platform === "instagram" && effectiveType === "reels" && videos.length === 0 && input.mediaUrls.length > 0) {
    issues.push({
      level: "error",
      code: "IG_REELS_VIDEO_REQUIRED",
      message: "Instagram Reels requires a video file (MP4/MOV).",
      platform,
      channelId,
    });
  }

  if (
    platform === "facebook" &&
    effectiveType === "link" &&
    !input.platformOptions?.facebook?.link_url &&
    input.mediaUrls.length === 0
  ) {
    issues.push({
      level: "error",
      code: "FB_LINK_URL_REQUIRED",
      message: "Facebook Link Post requires a link_url in Facebook platform options.",
      platform,
      channelId,
    });
  }

  if (platform === "threads" && effectiveType === "thread_chain") {
    const items = input.platformOptions?.threads?.thread_items || [];
    items.forEach((item, idx) => {
      if (item.text.length > cfg.maxCaptionLength) {
        issues.push({
          level: "error",
          code: "THREAD_ITEM_TOO_LONG",
          message: `Threads chain item #${idx + 1} exceeds 500 characters (${item.text.length}).`,
          platform,
          channelId,
        });
      }
    });
  }

  if (platform === "youtube") {
    if (videos.length === 0) {
      issues.push({
        level: "error",
        code: "VIDEO_REQUIRED",
        message: "YouTube requires a video file (MP4/MOV).",
        platform,
        channelId,
      });
    }
    const ytTitle = input.platformOptions?.youtube?.title || input.title || "";
    if (ytTitle.length > 100) {
      issues.push({
        level: "error",
        code: "YT_TITLE_TOO_LONG",
        message: `YouTube video title exceeds 100 characters (${ytTitle.length}).`,
        platform,
        channelId,
      });
    }
  }

  if (platform === "tiktok") {
    if (effectiveType === "photo") {
      if (images.length === 0) {
        issues.push({
          level: "error",
          code: "TIKTOK_PHOTO_REQUIRED",
          message: "TikTok Photo mode requires at least 1 image.",
          platform,
          channelId,
        });
      }
    } else if (videos.length === 0) {
      issues.push({
        level: "error",
        code: "VIDEO_REQUIRED",
        message: "TikTok video publishing requires an MP4/MOV video file.",
        platform,
        channelId,
      });
    }
  }

  if (images.length > cfg.maxImages && cfg.maxImages > 0) {
    issues.push({
      level: "error",
      code: "TOO_MANY_IMAGES",
      message: `${cfg.displayName} supports up to ${cfg.maxImages} images per post.`,
      platform,
      channelId,
    });
  }

  for (const v of videos) {
    if (v.sizeBytes && v.sizeBytes > cfg.maxVideoSizeMb * 1024 * 1024) {
      issues.push({
        level: "error",
        code: "VIDEO_TOO_LARGE",
        message: `Video exceeds ${cfg.displayName} limit of ${cfg.maxVideoSizeMb}MB.`,
        platform,
        channelId,
      });
    }
    const maxSec =
      platform === "youtube" && effectiveType === "shorts"
        ? 60
        : cfg.maxVideoDurationSeconds;
    if (v.durationSeconds && v.durationSeconds > maxSec) {
      issues.push({
        level: "warning",
        code: "VIDEO_TOO_LONG",
        message: `Video (${Math.round(v.durationSeconds)}s) exceeds ${cfg.displayName} ${effectiveType} limit of ${maxSec}s.`,
        platform,
        channelId,
      });
    }
  }

  return issues;
}
