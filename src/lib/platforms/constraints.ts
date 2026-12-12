import type { ChannelRecord, Platform } from "@/lib/db/types";
import type {
  PlatformLimitsConfig,
  PlatformValidationInput,
  ValidationIssue,
} from "./types";

export const PLATFORM_LIMITS: Record<Platform, PlatformLimitsConfig> = {
  instagram: {
    platform: "instagram",
    displayName: "Instagram",
    supportedContentTypes: ["post", "reels", "story"],
    maxCaptionLength: 2200,
    mediaRequired: true,
    requiresVideoOnly: false,
    maxImages: 10,
    maxVideoSizeMb: 300,
    maxVideoDurationSeconds: 90,
    supportsFirstComment: true,
    requiresBusinessOrCreator: true,
    requiresLinkedFacebookPage: true,
    supportsTokenRefresh: true,
    oauthNote:
      "Instagram Business / Creator accounts must be linked to a connected Facebook Page via Meta Graph API.",
  },
  facebook: {
    platform: "facebook",
    displayName: "Facebook Page",
    supportedContentTypes: ["post", "reels", "story"],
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
    supportedContentTypes: ["text", "post"],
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
    oauthNote: "Uses Meta Threads Graph API with text, image, and video publishing.",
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
    supportedContentTypes: ["video", "shorts"],
    maxCaptionLength: 2200,
    mediaRequired: true,
    requiresVideoOnly: true,
    maxImages: 0,
    maxVideoSizeMb: 500,
    maxVideoDurationSeconds: 600,
    supportsFirstComment: false,
    requiresBusinessOrCreator: true,
    requiresLinkedFacebookPage: false,
    supportsTokenRefresh: true,
    oauthNote: "Requires a TikTok Business account via TikTok Content Posting API.",
  },
};

export function validateForPlatform(
  platform: Platform,
  input: PlatformValidationInput,
  channel?: Pick<ChannelRecord, "id" | "platform" | "status" | "metadata">
): ValidationIssue[] {
  const cfg = PLATFORM_LIMITS[platform];
  const issues: ValidationIssue[] = [];
  const channelId = channel?.id;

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
    (input.contentType === "reels" || input.contentType === "story") &&
    input.mediaUrls.length === 0
  ) {
    issues.push({
      level: "error",
      code: "REELS_MEDIA_REQUIRED",
      message: `${cfg.displayName} ${input.contentType} requires at least 1 media file.`,
      platform,
      channelId,
    });
  }

  if (cfg.requiresVideoOnly && videos.length === 0) {
    issues.push({
      level: "error",
      code: "VIDEO_REQUIRED",
      message: `${cfg.displayName} requires a video file (MP4/MOV).`,
      platform,
      channelId,
    });
  }

  if (!cfg.requiresVideoOnly && images.length > cfg.maxImages) {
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
      platform === "youtube" && input.contentType === "shorts"
        ? 60
        : cfg.maxVideoDurationSeconds;
    if (v.durationSeconds && v.durationSeconds > maxSec) {
      issues.push({
        level: "warning",
        code: "VIDEO_TOO_LONG",
        message: `Video (${Math.round(v.durationSeconds)}s) exceeds ${cfg.displayName} ${input.contentType} limit of ${maxSec}s.`,
        platform,
        channelId,
      });
    }
  }

  if (platform === "instagram" && input.contentType === "reels" && videos.length === 0 && input.mediaUrls.length > 0) {
    issues.push({
      level: "error",
      code: "IG_REELS_VIDEO_REQUIRED",
      message: "Instagram Reels requires a video file (MP4/MOV).",
      platform,
      channelId,
    });
  }

  return issues;
}
