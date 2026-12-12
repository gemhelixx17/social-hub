"use client";

import React from "react";
import { Heart, MessageCircle, Share2, Bookmark, ThumbsUp, Repeat2, Play } from "lucide-react";
import type { ContentType, MediaItem, Platform } from "@/lib/db/types";
import { PlatformBadge } from "@/components/platforms/PlatformBadge";

interface PlatformPreviewProps {
  platform: Platform;
  username: string;
  displayName: string;
  caption: string;
  title?: string;
  firstComment?: string;
  contentType: ContentType;
  mediaUrls: MediaItem[];
}

export function PlatformPreview({
  platform,
  username,
  displayName,
  caption,
  title,
  firstComment,
  contentType,
  mediaUrls,
}: PlatformPreviewProps) {
  const firstMedia = mediaUrls[0];

  const MediaBox = ({ aspect = "aspect-square" }: { aspect?: string }) => {
    if (!firstMedia) {
      return (
        <div
          className={`flex ${aspect} w-full items-center justify-center rounded-lg border border-dashed bg-secondary/40 text-xs text-muted-foreground`}
        >
          No media attached
        </div>
      );
    }
    if (firstMedia.type === "video") {
      return (
        <div className={`relative ${aspect} w-full overflow-hidden rounded-lg bg-zinc-900`}>
          <video
            src={firstMedia.url}
            className="h-full w-full object-cover"
            muted
            playsInline
          />
          <div className="absolute inset-0 flex items-center justify-center bg-black/25">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-zinc-900">
              <Play className="h-4 w-4 fill-current" />
            </div>
          </div>
          {mediaUrls.length > 1 && (
            <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
              +{mediaUrls.length - 1}
            </span>
          )}
        </div>
      );
    }
    return (
      <div className={`relative ${aspect} w-full overflow-hidden rounded-lg bg-secondary`}>
        <img
          src={firstMedia.url}
          alt={firstMedia.filename || "Preview"}
          className="h-full w-full object-cover"
        />
        {mediaUrls.length > 1 && (
          <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
            1 / {mediaUrls.length}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="rounded-xl border bg-background p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <PlatformBadge platform={platform} />
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {contentType}
        </span>
      </div>

      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
          {displayName.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{displayName}</p>
          <p className="truncate text-[11px] text-muted-foreground">@{username}</p>
        </div>
      </div>

      {/* Platform-specific layout */}
      {platform === "threads" && (
        <div className="mt-3 space-y-2.5">
          <p className="whitespace-pre-wrap text-xs leading-relaxed">
            {caption || "Start typing your Threads post..."}
          </p>
          {firstMedia && <MediaBox aspect="aspect-video" />}
          <div className="flex items-center gap-4 pt-1 text-muted-foreground">
            <Heart className="h-4 w-4" />
            <MessageCircle className="h-4 w-4" />
            <Repeat2 className="h-4 w-4" />
            <Share2 className="h-4 w-4" />
          </div>
        </div>
      )}

      {platform === "facebook" && (
        <div className="mt-3 space-y-2.5">
          <p className="whitespace-pre-wrap text-xs leading-relaxed">
            {caption || "Write something for your Facebook Page..."}
          </p>
          {firstMedia && <MediaBox aspect="aspect-video" />}
          <div className="flex items-center justify-between border-t pt-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <ThumbsUp className="h-3.5 w-3.5" /> Like
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="h-3.5 w-3.5" /> Comment
            </span>
            <span className="inline-flex items-center gap-1">
              <Share2 className="h-3.5 w-3.5" /> Share
            </span>
          </div>
          {firstComment && (
            <div className="rounded-lg bg-secondary/60 p-2 text-[11px]">
              <span className="font-semibold">First comment: </span>
              {firstComment}
            </div>
          )}
        </div>
      )}

      {platform === "instagram" && (
        <div className="mt-3 space-y-2.5">
          <MediaBox aspect={contentType === "reels" || contentType === "story" ? "aspect-[9/14]" : "aspect-square"} />
          <div className="flex items-center justify-between text-muted-foreground">
            <div className="flex items-center gap-3">
              <Heart className="h-4 w-4" />
              <MessageCircle className="h-4 w-4" />
              <Share2 className="h-4 w-4" />
            </div>
            <Bookmark className="h-4 w-4" />
          </div>
          <p className="whitespace-pre-wrap text-xs leading-relaxed">
            <span className="font-semibold">@{username} </span>
            {caption || "Your Instagram caption appears here..."}
          </p>
          {firstComment && (
            <div className="rounded-lg bg-secondary/60 p-2 text-[11px]">
              <span className="font-semibold">@{username} </span>
              {firstComment}
            </div>
          )}
        </div>
      )}

      {platform === "youtube" && (
        <div className="mt-3 space-y-2.5">
          <MediaBox aspect={contentType === "shorts" ? "aspect-[9/14]" : "aspect-video"} />
          <div>
            <p className="text-xs font-bold">
              {title?.trim() || caption.split("\n")[0] || "YouTube Video Title"}
            </p>
            <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[11px] text-muted-foreground">
              {caption || "Video description..."}
            </p>
          </div>
        </div>
      )}

      {platform === "tiktok" && (
        <div className="mt-3 space-y-2">
          <div className="relative overflow-hidden rounded-xl bg-zinc-950 text-white">
            <MediaBox aspect="aspect-[9/14]" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3">
              <p className="text-xs font-semibold">@{username}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] text-white/90">
                {caption || "TikTok caption..."}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
