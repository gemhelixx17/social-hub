import React from "react";
import type { Platform } from "@/lib/db/types";
import { cn } from "@/lib/utils";

export const PLATFORM_META: Record<
  Platform,
  {
    name: string;
    short: string;
    bg: string;
    text: string;
    border: string;
    dot: string;
  }
> = {
  instagram: {
    name: "Instagram",
    short: "IG",
    bg: "bg-pink-500/12",
    text: "text-pink-700 dark:text-pink-300",
    border: "border-pink-500/25",
    dot: "bg-pink-500",
  },
  facebook: {
    name: "Facebook",
    short: "FB",
    bg: "bg-blue-600/12",
    text: "text-blue-700 dark:text-blue-300",
    border: "border-blue-600/25",
    dot: "bg-blue-600",
  },
  threads: {
    name: "Threads",
    short: "TH",
    bg: "bg-zinc-900/10 dark:bg-zinc-100/10",
    text: "text-zinc-900 dark:text-zinc-100",
    border: "border-zinc-500/25",
    dot: "bg-zinc-800 dark:bg-zinc-200",
  },
  youtube: {
    name: "YouTube",
    short: "YT",
    bg: "bg-red-600/12",
    text: "text-red-700 dark:text-red-300",
    border: "border-red-600/25",
    dot: "bg-red-600",
  },
  tiktok: {
    name: "TikTok",
    short: "TT",
    bg: "bg-teal-600/12",
    text: "text-teal-700 dark:text-teal-300",
    border: "border-teal-600/25",
    dot: "bg-teal-500",
  },
};

export function PlatformGlyph({
  platform,
  className,
}: {
  platform: Platform;
  className?: string;
}) {
  switch (platform) {
    case "instagram":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("h-4 w-4", className)}
          aria-hidden="true"
        >
          <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
          <circle cx="12" cy="12" r="4.2" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "facebook":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={cn("h-4 w-4", className)}
          aria-hidden="true"
        >
          <path d="M13.8 21v-7.7h2.6l.4-3h-3V8.4c0-.87.24-1.46 1.49-1.46H17V4.25c-.3-.04-1.33-.13-2.53-.13-2.5 0-4.22 1.53-4.22 4.34v1.84H7.5v3h2.75V21h3.55z" />
        </svg>
      );
    case "threads":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={cn("h-4 w-4", className)}
          aria-hidden="true"
        >
          <path d="M15.93 11.1c-.13-.06-.26-.12-.4-.18-.24-1.93-1.35-3.03-3.4-3.05-1.21-.01-2.22.49-2.85 1.4l1.55 1.06c.42-.63 1.07-.77 1.3-.77.67.01 1.18.21 1.5.58.24.28.4.66.48 1.14-.72-.12-1.5-.15-2.32-.06-2.06.23-3.39 1.4-3.3 3.17.05.96.53 1.79 1.35 2.33.69.46 1.58.68 2.51.63 1.22-.07 2.18-.53 2.85-1.38.51-.64.83-1.46.97-2.46.59.35 1.02.82 1.26 1.38.4 1.03.32 2.71-.64 3.67-.96.97-2.21 1.44-4.13 1.45-2.16-.02-3.83-.72-4.96-2.08C6.64 16.58 6.1 14.66 6.08 12c.02-2.66.56-4.58 1.61-5.89 1.13-1.36 2.8-2.06 4.96-2.08 2.18.02 3.88.72 5.05 2.09.56.66.98 1.47 1.25 2.41l1.8-.48c-.33-1.22-.88-2.28-1.64-3.17C17.57 3.07 15.39 2.14 12.66 2.12h-.02c-2.72.02-4.88.95-6.41 2.76C4.88 6.5 4.19 8.9 4.17 12v.01c.02 3.1.71 5.5 2.06 7.11 1.53 1.81 3.69 2.74 6.41 2.76h.02c2.42-.02 4.14-.67 5.42-1.95 1.65-1.65 1.73-4.13 1.04-5.87-.46-1.15-1.32-2.08-2.51-2.71l-.68-.25zm-3.64 4.38c-.85.05-1.74-.33-1.78-1.14-.03-.61.44-1.29 1.81-1.44.44-.05.87-.04 1.29.01-.08 1.57-.63 2.49-1.32 2.57z" />
        </svg>
      );
    case "youtube":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={cn("h-4 w-4", className)}
          aria-hidden="true"
        >
          <path d="M21.58 7.19a2.76 2.76 0 0 0-1.94-1.95C17.93 4.78 12 4.78 12 4.78s-5.93 0-7.64.46A2.76 2.76 0 0 0 2.42 7.2 28.9 28.9 0 0 0 1.96 12a28.9 28.9 0 0 0 .46 4.81 2.76 2.76 0 0 0 1.94 1.95c1.71.46 7.64.46 7.64.46s5.93 0 7.64-.46a2.76 2.76 0 0 0 1.94-1.95c.46-1.71.46-4.81.46-4.81s0-3.1-.46-4.81zM9.95 15.05V8.95L15.22 12l-5.27 3.05z" />
        </svg>
      );
    case "tiktok":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={cn("h-4 w-4", className)}
          aria-hidden="true"
        >
          <path d="M19.32 6.62a4.8 4.8 0 0 1-3.36-1.39A4.77 4.77 0 0 1 14.57 2h-3.18v13.17a2.68 2.68 0 0 1-2.68 2.67 2.68 2.68 0 0 1-2.68-2.67 2.68 2.68 0 0 1 2.68-2.68c.28 0 .54.04.8.12V9.36a5.88 5.88 0 0 0-.8-.05A5.86 5.86 0 0 0 2.85 15.17 5.86 5.86 0 0 0 8.71 21a5.86 5.86 0 0 0 5.86-5.83V8.53a7.95 7.95 0 0 0 4.75 1.56V6.62z" />
        </svg>
      );
  }
}

export function PlatformIcon({
  platform,
  className,
}: {
  platform: Platform;
  className?: string;
}) {
  const meta = PLATFORM_META[platform];
  return (
    <span
      className={cn(
        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
        meta.bg,
        meta.text,
        meta.border,
        className
      )}
      title={meta.name}
    >
      <PlatformGlyph platform={platform} className="h-[60%] w-[60%]" />
    </span>
  );
}

export function PlatformBadge({
  platform,
  className,
}: {
  platform: Platform;
  className?: string;
}) {
  const meta = PLATFORM_META[platform];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        meta.bg,
        meta.text,
        meta.border,
        className
      )}
    >
      <PlatformGlyph platform={platform} className="h-3.5 w-3.5 shrink-0" />
      {meta.name}
    </span>
  );
}
