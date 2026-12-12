"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Send,
  CalendarClock,
  ListPlus,
  Upload,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  Trash2,
  Plus,
  Check,
  Save,
  FolderOpen,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PlatformGlyph, PlatformIcon, PLATFORM_META } from "@/components/platforms/PlatformBadge";
import { PlatformPreview } from "@/components/composer/PlatformPreview";
import { useToast } from "@/components/ui/toast";
import type {
  ChannelRecord,
  ContentType,
  MediaAssetRecord,
  MediaItem,
  Platform,
} from "@/lib/db/types";
import { PLATFORM_LIMITS, validateForPlatform } from "@/lib/platforms/constraints";

function getVideoDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    if (!file.type.startsWith("video/")) {
      resolve(undefined);
      return;
    }
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(video.src);
      resolve(Number.isFinite(video.duration) ? video.duration : undefined);
    };
    video.onerror = () => resolve(undefined);
    video.src = URL.createObjectURL(file);
  });
}

export default function CreatePostPage() {
  const router = useRouter();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [channels, setChannels] = useState<ChannelRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [perChannelCaptions, setPerChannelCaptions] = useState<Record<string, string>>({});
  const [activeCaptionTab, setActiveCaptionTab] = useState<string>("master");
  const [firstComment, setFirstComment] = useState("");
  const [contentType, setContentType] = useState<ContentType>("post");
  const [title, setTitle] = useState("");
  const [mediaUrls, setMediaUrls] = useState<MediaItem[]>([]);
  const [externalUrlInput, setExternalUrlInput] = useState("");
  const [scheduleInput, setScheduleInput] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [timezone, setTimezone] = useState("UTC");

  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<string>("");
  const [previewPlatform, setPreviewPlatform] = useState<Platform>("instagram");

  const [showAiModal, setShowAiModal] = useState(false);
  const [aiTopic, setAiTopic] = useState("");
  const [aiTone, setAiTone] = useState<"professional" | "casual" | "witty" | "concise">("professional");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiVariants, setAiVariants] = useState<
    Array<{ label: string; caption: string; firstComment: string }>
  >([]);

  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<MediaAssetRecord[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mediaUrlParam = params.get("mediaUrl");
    if (mediaUrlParam) {
      const mediaTypeParam = params.get("mediaType") === "video" ? "video" : "image";
      const mediaNameParam = params.get("mediaName") || "library-asset";
      setMediaUrls([{ url: mediaUrlParam, type: mediaTypeParam, filename: mediaNameParam }]);
    }

    Promise.all([
      fetch("/api/channels").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([chData, meData]) => {
      const list: ChannelRecord[] = chData.channels || [];
      setChannels(list);
      if (list.length > 0) {
        setSelectedIds([list[0].id]);
        setPreviewPlatform(list[0].platform);
      }
      if (meData.user?.timezone) {
        setTimezone(meData.user.timezone);
      }
    });
  }, []);

  const selectedChannels = useMemo(
    () => channels.filter((c) => selectedIds.includes(c.id)),
    [channels, selectedIds]
  );

  useEffect(() => {
    if (selectedChannels.length > 0 && !selectedChannels.some((c) => c.platform === previewPlatform)) {
      setPreviewPlatform(selectedChannels[0].platform);
    }
  }, [selectedChannels, previewPlatform]);

  // Auto-save drafts every 2s after edits when user has written something
  useEffect(() => {
    if (!caption.trim() && mediaUrls.length === 0) return;
    const timer = setTimeout(async () => {
      try {
        setDraftStatus("Saving draft...");
        const payload = {
          caption,
          mediaUrls,
          firstComment: firstComment || null,
          contentType,
          title: title || null,
          status: "draft" as const,
          channels: selectedIds.map((channelId) => ({
            channelId,
            perChannelCaption: perChannelCaptions[channelId] || null,
          })),
        };
        if (draftId) {
          await fetch(`/api/posts/${draftId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        } else {
          const res = await fetch("/api/posts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, mode: "draft" }),
          });
          const data = await res.json();
          if (data.post?.id) setDraftId(data.post.id);
        }
        setDraftStatus(`Draft saved ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      } catch {
        setDraftStatus("");
      }
    }, 2000);

    return () => clearTimeout(timer);
  }, [caption, mediaUrls, firstComment, contentType, title, selectedIds, perChannelCaptions, draftId]);

  const toggleChannel = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const files = Array.from(fileList);
      const durations = await Promise.all(files.map((f) => getVideoDuration(f)));
      const formData = new FormData();
      files.forEach((f) => formData.append("file", f));

      const res = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Upload rejected", description: data.error, variant: "error" });
        return;
      }
      const added: MediaItem[] = (data.files || []).map((f: MediaItem, idx: number) => ({
        ...f,
        durationSeconds: durations[idx],
      }));
      setMediaUrls((prev) => [...prev, ...added]);
      toast({ title: `Uploaded ${added.length} file(s)`, variant: "success" });
    } catch {
      toast({ title: "Upload error", variant: "error" });
    } finally {
      setUploading(false);
    }
  };

  const handleAddExternalUrl = () => {
    const trimmed = externalUrlInput.trim();
    if (!trimmed) return;
    const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(trimmed);
    setMediaUrls((prev) => [
      ...prev,
      {
        url: trimmed,
        type: isVideo ? "video" : "image",
        filename: trimmed.split("/").pop() || "external-media",
      },
    ]);
    setExternalUrlInput("");
  };

  // Run adapter validation across all selected channels
  const validationIssues = useMemo(() => {
    return selectedChannels.flatMap((ch) => {
      const chCaption = perChannelCaptions[ch.id]?.trim() || caption;
      return validateForPlatform(
        ch.platform,
        { caption: chCaption, mediaUrls, contentType, title },
        ch
      );
    });
  }, [selectedChannels, perChannelCaptions, caption, mediaUrls, contentType, title]);

  const hasErrors = validationIssues.some((i) => i.level === "error");

  const supportsFirstComment = selectedChannels.some(
    (c) => PLATFORM_LIMITS[c.platform].supportsFirstComment
  );
  const includesYouTube = selectedChannels.some((c) => c.platform === "youtube");

  const openLibraryPicker = async () => {
    setShowLibraryModal(true);
    const res = await fetch("/api/media");
    if (res.ok) {
      const data = await res.json();
      setLibraryAssets(data.assets || []);
    }
  };

  const handleGenerateAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiTopic.trim()) return;
    setAiLoading(true);
    try {
      const res = await fetch("/api/ai/caption", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: aiTopic.trim(),
          tone: aiTone,
          includeHashtags: true,
          platforms: selectedChannels.map((c) => c.platform),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "AI generation failed", description: data.error, variant: "error" });
        return;
      }
      setAiVariants(data.variants || []);
    } finally {
      setAiLoading(false);
    }
  };

  const submitPost = async (
    mode: "publish_now" | "schedule" | "queue" | "pending_approval" | "draft"
  ) => {
    if (selectedIds.length === 0) {
      toast({ title: "Select at least 1 channel", variant: "error" });
      return;
    }

    setSubmitting(true);
    try {
      const scheduledAtIso =
        mode === "schedule" ? new Date(scheduleInput).toISOString() : null;

      if (draftId) {
        await fetch(`/api/posts/${draftId}`, { method: "DELETE" });
      }

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption,
          mediaUrls,
          firstComment: supportsFirstComment && firstComment.trim() ? firstComment.trim() : null,
          contentType,
          title: includesYouTube && title.trim() ? title.trim() : null,
          mode,
          scheduledAt: scheduledAtIso,
          channels: selectedIds.map((channelId) => ({
            channelId,
            perChannelCaption: perChannelCaptions[channelId]?.trim() || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Failed to submit post", description: data.error, variant: "error" });
        return;
      }

      toast({
        title:
          mode === "publish_now"
            ? "Publishing started in background"
            : mode === "queue"
            ? "Added to next queue slot"
            : mode === "pending_approval"
            ? "Submitted for admin approval"
            : mode === "draft"
            ? "Saved as draft"
            : "Post scheduled",
        variant: "success",
      });
      router.push("/queue");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const activePreviewChannel =
    selectedChannels.find((c) => c.platform === previewPlatform) ||
    channels.find((c) => c.platform === previewPlatform);

  const previewCaption = activePreviewChannel
    ? perChannelCaptions[activePreviewChannel.id]?.trim() || caption
    : caption;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Create Post</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Compose once, customize per platform, preview live, and schedule or publish now.
          </p>
        </div>
        {draftStatus && (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Save className="h-3.5 w-3.5" />
            {draftStatus}
          </span>
        )}
      </div>

      {channels.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <p className="text-base font-semibold">Connect a channel first</p>
          <p className="mt-1 text-xs text-muted-foreground">
            You need at least one connected social channel to compose and publish posts.
          </p>
          <Link href="/channels" className="mt-4 inline-block">
            <Button>Connect Channel</Button>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left Composer Column */}
          <div className="space-y-5 xl:col-span-7">
            {/* 1. Channel Selection */}
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">1. Select Channels</h2>
                <span className="text-xs text-muted-foreground">
                  {selectedIds.length} selected
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {channels.map((ch) => {
                  const selected = selectedIds.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleChannel(ch.id)}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        selected
                          ? "border-primary bg-accent text-accent-foreground"
                          : "bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <PlatformIcon platform={ch.platform} className="h-5 w-5 text-[9px]" />
                      <span>{ch.displayName}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-primary" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Format & Caption */}
            <div className="rounded-xl border bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">2. Content &amp; Per-Channel Captions</h2>
                <div className="flex items-center gap-2">
                  <Select
                    value={contentType}
                    onChange={(e) => setContentType(e.target.value as ContentType)}
                    className="h-8 w-36 text-xs"
                  >
                    <option value="post">Feed Post</option>
                    <option value="reels">Reels</option>
                    <option value="story">Story</option>
                    <option value="shorts">Shorts</option>
                    <option value="video">Long Video</option>
                    <option value="text">Text Post</option>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAiModal(true)}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    AI Writer
                  </Button>
                </div>
              </div>

              {includesYouTube && (
                <div className="space-y-1">
                  <label className="text-xs font-medium">YouTube Video Title</label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Enter YouTube video or Shorts title..."
                  />
                </div>
              )}

              {/* Tabs for Master vs Per-Channel override */}
              <div className="flex flex-wrap gap-1.5 border-b pb-2">
                <button
                  type="button"
                  onClick={() => setActiveCaptionTab("master")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    activeCaptionTab === "master"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  Master Caption
                </button>
                {selectedChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setActiveCaptionTab(ch.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      activeCaptionTab === ch.id
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    <PlatformGlyph platform={ch.platform} className="h-3.5 w-3.5 shrink-0" />
                    <span className="max-w-[100px] truncate">{ch.username}</span>
                    {perChannelCaptions[ch.id]?.trim() && (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    )}
                  </button>
                ))}
              </div>

              {activeCaptionTab === "master" ? (
                <Textarea
                  rows={5}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Write your main post caption here... (Tip: include [FAIL] in mock mode to test failure + retry)"
                />
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-muted-foreground">
                    Optional channel-specific override. Leave blank to use Master Caption.
                  </p>
                  <Textarea
                    rows={5}
                    value={perChannelCaptions[activeCaptionTab] ?? ""}
                    onChange={(e) =>
                      setPerChannelCaptions((prev) => ({
                        ...prev,
                        [activeCaptionTab]: e.target.value,
                      }))
                    }
                    placeholder={caption || "Custom caption for this channel..."}
                  />
                </div>
              )}

              {/* Character Counts per selected platform */}
              {selectedChannels.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedChannels.map((ch) => {
                    const max = PLATFORM_LIMITS[ch.platform].maxCaptionLength;
                    const len = (perChannelCaptions[ch.id]?.trim() || caption).length;
                    const over = len > max;
                    return (
                      <Badge key={ch.id} variant={over ? "destructive" : "secondary"}>
                        <PlatformGlyph platform={ch.platform} className="h-3 w-3 shrink-0" />
                        {PLATFORM_META[ch.platform].name}: {len} / {max}
                      </Badge>
                    );
                  })}
                </div>
              )}

              {supportsFirstComment && (
                <div className="space-y-1 pt-1">
                  <label className="text-xs font-medium">
                    First Comment (Instagram &amp; Facebook)
                  </label>
                  <Input
                    value={firstComment}
                    onChange={(e) => setFirstComment(e.target.value)}
                    placeholder="Add hashtags or CTA link as the first comment..."
                  />
                </div>
              )}
            </div>

            {/* 3. Media Upload */}
            <div className="rounded-xl border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">3. Media Upload</h2>
                <Button type="button" size="sm" variant="outline" onClick={() => void openLibraryPicker()}>
                  <FolderOpen className="h-3.5 w-3.5" />
                  From Library
                </Button>
              </div>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void handleFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                  dragging
                    ? "border-primary bg-accent/50"
                    : "border-border hover:border-primary/50"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                  className="hidden"
                  onChange={(e) => void handleFiles(e.target.files)}
                />
                <Upload className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="mt-2 text-xs font-medium">
                  {uploading
                    ? "Uploading media..."
                    : "Drag & drop images (JPG/PNG/WebP ≤ 10MB) or videos (MP4/MOV ≤ 500MB)"}
                </p>
              </div>

              <div className="flex gap-2">
                <Input
                  value={externalUrlInput}
                  onChange={(e) => setExternalUrlInput(e.target.value)}
                  placeholder="Or paste public media URL (https://...)"
                />
                <Button type="button" variant="outline" onClick={handleAddExternalUrl}>
                  <Plus className="h-4 w-4" />
                  Add URL
                </Button>
              </div>

              {mediaUrls.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {mediaUrls.map((m, idx) => (
                    <div key={`${m.url}-${idx}`} className="group relative overflow-hidden rounded-lg border">
                      {m.type === "video" ? (
                        <video src={m.url} className="h-28 w-full object-cover" muted />
                      ) : (
                        <img src={m.url} alt={m.filename || "media"} className="h-28 w-full object-cover" />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setMediaUrls((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute right-1.5 top-1.5 rounded-md bg-black/70 p-1 text-white opacity-90 hover:bg-red-600"
                        title="Remove media"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <div className="truncate bg-card px-2 py-1 text-[10px] text-muted-foreground">
                        {m.type.toUpperCase()} {m.durationSeconds ? `· ${Math.round(m.durationSeconds)}s` : ""}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Validation Warnings / Errors */}
            {validationIssues.length > 0 && (
              <div className="space-y-2 rounded-xl border bg-card p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Platform Validation
                </h3>
                {validationIssues.map((issue, idx) => (
                  <div
                    key={`${issue.code}-${idx}`}
                    className={`flex items-start gap-2 rounded-lg p-2.5 text-xs ${
                      issue.level === "error"
                        ? "bg-red-500/10 text-red-700 dark:text-red-300"
                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {issue.level === "error" ? (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{issue.message}</span>
                  </div>
                ))}
              </div>
            )}

            {/* 4. Schedule & Actions */}
            <div className="rounded-xl border bg-card p-5 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium">
                  Schedule Date &amp; Time ({timezone})
                </label>
                <Input
                  type="datetime-local"
                  value={scheduleInput}
                  onChange={(e) => setScheduleInput(e.target.value)}
                  className="max-w-xs"
                />
              </div>

              <div className="flex flex-col justify-between gap-3 border-t pt-4 sm:flex-row sm:items-center">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={submitting}
                    onClick={() => submitPost("draft")}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Draft
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={submitting || hasErrors}
                    onClick={() => submitPost("pending_approval")}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Submit for Approval
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={submitting || hasErrors}
                    onClick={() => submitPost("queue")}
                  >
                    <ListPlus className="h-3.5 w-3.5" />
                    Add to Queue
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={submitting || hasErrors}
                    onClick={() => submitPost("schedule")}
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    Schedule
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={submitting || hasErrors}
                    onClick={() => submitPost("publish_now")}
                  >
                    <Send className="h-3.5 w-3.5" />
                    Publish Now
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Live Preview Column */}
          <div className="space-y-4 xl:col-span-5">
            <div className="sticky top-6 rounded-xl border bg-card p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold">Live Platform Preview</h2>
                <p className="text-xs text-muted-foreground">
                  Inspect how your content adapts across all 5 platforms
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(["instagram", "facebook", "threads", "youtube", "tiktok"] as Platform[]).map(
                  (p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPreviewPlatform(p)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                        previewPlatform === p
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <PlatformGlyph platform={p} className="h-3.5 w-3.5 shrink-0" />
                      {PLATFORM_LIMITS[p].displayName}
                    </button>
                  )
                )}
              </div>

              <PlatformPreview
                platform={previewPlatform}
                username={activePreviewChannel?.username || "your.handle"}
                displayName={activePreviewChannel?.displayName || "Your Studio"}
                caption={previewCaption}
                title={title}
                firstComment={firstComment}
                contentType={contentType}
                mediaUrls={mediaUrls}
              />
            </div>
          </div>
        </div>
      )}

      {/* AI Caption Writer Modal */}
      <Modal
        open={showAiModal}
        onClose={() => setShowAiModal(false)}
        title="AI Caption Assistant"
        description="Generate tailored captions respecting your selected platforms' character limits."
      >
        <form onSubmit={handleGenerateAi} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">What is this post about?</label>
            <Textarea
              rows={2}
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="e.g. Launching our automated social media scheduling workflow"
              required
            />
          </div>
          <div className="flex items-end gap-3">
            <div className="flex-1 space-y-1">
              <label className="text-xs font-medium">Tone</label>
              <Select
                value={aiTone}
                onChange={(e) =>
                  setAiTone(
                    e.target.value as "professional" | "casual" | "witty" | "concise"
                  )
                }
              >
                <option value="professional">Professional</option>
                <option value="casual">Casual &amp; Warm</option>
                <option value="witty">Witty</option>
                <option value="concise">Short &amp; Concise</option>
              </Select>
            </div>
            <Button type="submit" disabled={aiLoading}>
              <Sparkles className="h-3.5 w-3.5" />
              {aiLoading ? "Generating..." : "Generate Ideas"}
            </Button>
          </div>
        </form>

        {aiVariants.length > 0 && (
          <div className="mt-5 space-y-3 border-t pt-4">
            {aiVariants.map((v, idx) => (
              <div key={idx} className="rounded-xl border bg-background p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <Badge variant="secondary">{v.label}</Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCaption(v.caption);
                      if (v.firstComment && supportsFirstComment) {
                        setFirstComment(v.firstComment);
                      }
                      setShowAiModal(false);
                      toast({ title: "Caption applied", variant: "success" });
                    }}
                  >
                    Apply Caption
                  </Button>
                </div>
                <p className="whitespace-pre-wrap text-xs text-foreground">{v.caption}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Media Library Picker Modal */}
      <Modal
        open={showLibraryModal}
        onClose={() => setShowLibraryModal(false)}
        title="Pick from Media Library"
        description="Click any saved asset to attach it to this post."
        className="max-w-2xl"
      >
        {libraryAssets.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No saved media assets yet. Upload files in Media Library or drag them directly.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {libraryAssets.map((asset) => {
              const isVideo = asset.mimeType.startsWith("video/");
              return (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    setMediaUrls((prev) => [
                      ...prev,
                      {
                        url: asset.url,
                        type: isVideo ? "video" : "image",
                        mimeType: asset.mimeType,
                        filename: asset.filename,
                        sizeBytes: asset.sizeBytes,
                      },
                    ]);
                    setShowLibraryModal(false);
                    toast({ title: `Attached ${asset.filename}`, variant: "success" });
                  }}
                  className="overflow-hidden rounded-xl border bg-background text-left transition-colors hover:border-primary"
                >
                  {isVideo ? (
                    <video src={asset.url} className="h-24 w-full object-cover" muted />
                  ) : (
                    <img
                      src={asset.url}
                      alt={asset.filename}
                      className="h-24 w-full object-cover"
                    />
                  )}
                  <div className="truncate px-2.5 py-1.5 text-[11px] font-medium">
                    {asset.filename}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
