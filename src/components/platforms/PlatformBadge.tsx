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
        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[10px] font-bold tracking-tight",
        meta.bg,
        meta.text,
        meta.border,
        className
      )}
      title={meta.name}
    >
      {meta.short}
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
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.name}
    </span>
  );
}
