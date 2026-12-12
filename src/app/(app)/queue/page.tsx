"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Send,
  RotateCcw,
  Trash2,
  PenSquare,
  ExternalLink,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PlatformIcon } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import type { PostStatus, PostWithRelations } from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

const STATUS_TABS: Array<{ key: "all" | PostStatus; label: string }> = [
  { key: "all", label: "All Posts" },
  { key: "queued", label: "Queued" },
  { key: "scheduled", label: "Scheduled" },
  { key: "publishing", label: "Publishing" },
  { key: "published", label: "Published" },
  { key: "failed", label: "Failed" },
  { key: "draft", label: "Drafts" },
];

export default function QueuePage() {
  const { toast } = useToast();
  const [posts, setPosts] = useState<PostWithRelations[]>([]);
  const [filter, setFilter] = useState<"all" | PostStatus>("all");
  const [expandedLogPostId, setExpandedLogPostId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadPosts = async () => {
    try {
      const res = await fetch("/api/posts");
      const data = await res.json();
      setPosts(data.posts || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPosts();
  }, []);

  const handlePublishNow = async (postId: string) => {
    const res = await fetch(`/api/posts/${postId}/publish-now`, { method: "POST" });
    if (res.ok) {
      toast({ title: "Publishing dispatched to worker", variant: "success" });
      setTimeout(loadPosts, 450);
    } else {
      toast({ title: "Failed to trigger publish", variant: "error" });
    }
  };

  const handleRetry = async (postId: string) => {
    const res = await fetch(`/api/posts/${postId}/retry`, { method: "POST" });
    if (res.ok) {
      toast({ title: "Retry queued in background worker", variant: "success" });
      setTimeout(loadPosts, 450);
    } else {
      toast({ title: "Retry failed", variant: "error" });
    }
  };

  const handleDelete = async (postId: string) => {
    if (!confirm("Delete this post?")) return;
    const res = await fetch(`/api/posts/${postId}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Post deleted", variant: "info" });
      await loadPosts();
    }
  };

  const filtered = filter === "all" ? posts : posts.filter((p) => p.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Publishing Queue</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track queued slots, scheduled posts, published URLs, and retry failed deliveries.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/channels">
            <Button variant="outline" size="sm">
              <Clock className="h-3.5 w-3.5" />
              Channel Schedules
            </Button>
          </Link>
          <Link href="/create">
            <Button size="sm">
              <PenSquare className="h-3.5 w-3.5" />
              Create Post
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_TABS.map((tab) => {
          const count =
            tab.key === "all"
              ? posts.length
              : posts.filter((p) => p.status === tab.key).length;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === tab.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label} ({count})
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">
          Loading posts...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border bg-card p-12 text-center">
          <p className="text-base font-semibold">No posts in this view</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Create a new post and add it to the queue or schedule it for later.
          </p>
          <Link href="/create" className="mt-4 inline-block">
            <Button size="sm">Create Post</Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((post) => {
            const expanded = expandedLogPostId === post.id;
            return (
              <div key={post.id} className="rounded-xl border bg-card p-5">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          post.status === "published"
                            ? "success"
                            : post.status === "failed"
                            ? "destructive"
                            : post.status === "publishing"
                            ? "warning"
                            : post.status === "queued"
                            ? "default"
                            : "secondary"
                        }
                        className="capitalize"
                      >
                        {post.status}
                      </Badge>
                      <Badge variant="outline" className="uppercase">
                        {post.contentType}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {post.status === "published"
                          ? `Published: ${formatDateTime(post.publishedAt)}`
                          : post.scheduledAt
                          ? `Scheduled: ${formatDateTime(post.scheduledAt)}`
                          : "Unscheduled draft"}
                      </span>
                    </div>

                    <p className="whitespace-pre-wrap text-sm text-foreground">
                      {post.caption || "(No caption)"}
                    </p>

                    {/* Per-Channel Status Chips */}
                    <div className="flex flex-wrap gap-2">
                      {post.postChannels.map((pc) => (
                        <div
                          key={pc.id}
                          className="inline-flex items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                        >
                          {pc.channel && <PlatformIcon platform={pc.channel.platform} className="h-5 w-5 text-[9px]" />}
                          <span className="font-medium">
                            {pc.channel?.displayName || pc.channelId}
                          </span>
                          <Badge
                            variant={
                              pc.status === "published"
                                ? "success"
                                : pc.status === "failed"
                                ? "destructive"
                                : "secondary"
                            }
                            className="px-1.5 py-0 text-[10px]"
                          >
                            {pc.status}
                          </Badge>
                          {pc.platformPostUrl && (
                            <a
                              href={pc.platformPostUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-primary hover:underline"
                              title="View platform post"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Failure Errors */}
                    {post.postChannels.some((pc) => pc.errorMessage) && (
                      <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-xs text-red-700 dark:text-red-300">
                        {post.postChannels
                          .filter((pc) => pc.errorMessage)
                          .map((pc) => (
                            <div key={pc.id} className="flex items-start gap-2">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>
                                <strong>{pc.channel?.displayName || pc.channelId}:</strong>{" "}
                                {pc.errorMessage}
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {post.status === "failed" && (
                      <Button size="sm" onClick={() => handleRetry(post.id)}>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    )}
                    {(post.status === "scheduled" ||
                      post.status === "queued" ||
                      post.status === "draft") && (
                      <Button size="sm" variant="outline" onClick={() => handlePublishNow(post.id)}>
                        <Send className="h-3.5 w-3.5" />
                        Publish Now
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpandedLogPostId(expanded ? null : post.id)}
                    >
                      Logs
                      {expanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => handleDelete(post.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Expandable Publish Logs */}
                {expanded && (
                  <div className="mt-4 border-t pt-3">
                    <p className="mb-2 text-xs font-semibold text-muted-foreground">
                      Publish Attempt Logs
                    </p>
                    <div className="space-y-1.5">
                      {post.postChannels.flatMap((pc) => pc.publishLogs || []).length === 0 ? (
                        <p className="text-xs text-muted-foreground">No publish attempts logged yet.</p>
                      ) : (
                        post.postChannels.flatMap((pc) =>
                          (pc.publishLogs || []).map((log) => (
                            <div
                              key={log.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/50 px-3 py-2 font-mono text-[11px]"
                            >
                              <span>
                                [{log.status.toUpperCase()}] {pc.channel?.platform || pc.channelId} —{" "}
                                {log.error || JSON.stringify(log.response)}
                              </span>
                              <span className="text-muted-foreground">
                                {formatDateTime(log.createdAt)}
                              </span>
                            </div>
                          ))
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
