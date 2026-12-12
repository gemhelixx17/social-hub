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
  Clock,
  CheckCircle2,
  XCircle,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ActionMenu } from "@/components/ui/action-menu";
import { PlatformIcon } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import type { PostStatus, PostWithRelations } from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

const STATUS_TABS: Array<{ key: "all" | PostStatus; label: string }> = [
  { key: "all", label: "All" },
  { key: "pending_approval", label: "Pending Approval" },
  { key: "queued", label: "Queued" },
  { key: "scheduled", label: "Scheduled" },
  { key: "published", label: "Published" },
  { key: "failed", label: "Failed" },
  { key: "draft", label: "Drafts" },
  { key: "rejected", label: "Rejected" },
];

export default function QueuePage() {
  const { toast } = useToast();
  const [posts, setPosts] = useState<PostWithRelations[]>([]);
  const [filter, setFilter] = useState<"all" | PostStatus>("all");
  const [expandedLogPostId, setExpandedLogPostId] = useState<string | null>(null);
  const [expandedCaptions, setExpandedCaptions] = useState<Record<string, boolean>>({});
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

  const handleApproval = async (
    postId: string,
    action: "approve" | "reject" | "submit"
  ) => {
    const note =
      action === "reject"
        ? window.prompt("Optional feedback note for the author:") || "Needs edits"
        : undefined;
    const res = await fetch(`/api/posts/${postId}/approval`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
    if (res.ok) {
      toast({
        title:
          action === "approve"
            ? "Post approved & moved to queue"
            : action === "reject"
            ? "Changes requested"
            : "Submitted for approval",
        variant: action === "reject" ? "info" : "success",
      });
      await loadPosts();
    } else {
      const data = await res.json();
      toast({ title: "Action failed", description: data.error, variant: "error" });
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
            Manage queued slots, scheduled posts, approvals, and publish logs.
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
          if (
            (tab.key === "pending_approval" || tab.key === "rejected") &&
            count === 0 &&
            filter !== tab.key
          ) {
            return null;
          }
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
            const captionExpanded = !!expandedCaptions[post.id];
            const isLongCaption = post.caption.length > 140;

            return (
              <div key={post.id} className="rounded-xl border bg-card p-4 sm:p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          post.status === "published"
                            ? "success"
                            : post.status === "failed" || post.status === "rejected"
                            ? "destructive"
                            : post.status === "publishing" || post.status === "pending_approval"
                            ? "warning"
                            : post.status === "queued"
                            ? "default"
                            : "secondary"
                        }
                        className="capitalize"
                      >
                        {post.status.replace("_", " ")}
                      </Badge>
                      <Badge variant="outline" className="uppercase">
                        {post.contentType}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {post.status === "published"
                          ? `Published ${formatDateTime(post.publishedAt)}`
                          : post.scheduledAt
                          ? `Scheduled ${formatDateTime(post.scheduledAt)}`
                          : "Unscheduled draft"}
                      </span>
                    </div>

                    <div>
                      <p
                        className={`whitespace-pre-wrap text-sm text-foreground ${
                          !captionExpanded && isLongCaption ? "line-clamp-2" : ""
                        }`}
                      >
                        {post.caption || "(No caption)"}
                      </p>
                      {isLongCaption && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCaptions((p) => ({
                              ...p,
                              [post.id]: !p[post.id],
                            }))
                          }
                          className="mt-0.5 text-xs font-medium text-primary hover:underline"
                        >
                          {captionExpanded ? "Show less" : "Read more"}
                        </button>
                      )}
                    </div>

                    {post.approvalNote && (
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        Approval note: {post.approvalNote}
                      </p>
                    )}

                    {/* Per-Channel Status Chips */}
                    <div className="flex flex-wrap gap-2">
                      {post.postChannels.map((pc) => (
                        <div
                          key={pc.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1 text-xs"
                        >
                          {pc.channel && (
                            <PlatformIcon platform={pc.channel.platform} className="h-4 w-4" />
                          )}
                          <span className="max-w-[140px] truncate font-medium">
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
                            {pc.status.replace("_", " ")}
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

                  {/* Contextual Primary Action + Clean Overflow Menu */}
                  <div className="flex shrink-0 items-center gap-2">
                    {post.status === "pending_approval" && (
                      <Button size="sm" onClick={() => void handleApproval(post.id, "approve")}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                    )}
                    {post.status === "failed" && (
                      <Button size="sm" onClick={() => void handleRetry(post.id)}>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    )}
                    {(post.status === "scheduled" ||
                      post.status === "queued" ||
                      post.status === "draft") && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handlePublishNow(post.id)}
                      >
                        <Send className="h-3.5 w-3.5" />
                        Publish Now
                      </Button>
                    )}

                    <ActionMenu
                      items={[
                        ...(post.status === "pending_approval"
                          ? [
                              {
                                label: "Request Changes",
                                icon: <XCircle className="h-3.5 w-3.5" />,
                                onClick: () => void handleApproval(post.id, "reject"),
                              },
                            ]
                          : []),
                        ...(post.status === "draft" || post.status === "rejected"
                          ? [
                              {
                                label: "Submit for Approval",
                                icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                                onClick: () => void handleApproval(post.id, "submit"),
                              },
                            ]
                          : []),
                        {
                          label: expanded ? "Hide Publish Logs" : "View Publish Logs",
                          icon: <FileText className="h-3.5 w-3.5" />,
                          onClick: () => setExpandedLogPostId(expanded ? null : post.id),
                        },
                        {
                          label: "Delete Post",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          destructive: true,
                          dividerBefore: true,
                          onClick: () => void handleDelete(post.id),
                        },
                      ]}
                    />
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
                        <p className="text-xs text-muted-foreground">
                          No publish attempts logged yet.
                        </p>
                      ) : (
                        post.postChannels.flatMap((pc) =>
                          (pc.publishLogs || []).map((log) => (
                            <div
                              key={log.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/50 px-3 py-2 font-mono text-[11px]"
                            >
                              <span>
                                [{log.status.toUpperCase()}] {pc.channel?.platform || pc.channelId}{" "}
                                — {log.error || JSON.stringify(log.response)}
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
