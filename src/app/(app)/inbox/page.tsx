"use client";

import React, { useEffect, useState } from "react";
import {
  Inbox,
  Send,
  MessageSquare,
  Mail,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, Textarea } from "@/components/ui/input";
import { PlatformIcon } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import type { Platform } from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

interface InboxItem {
  id: string;
  kind: "comment" | "dm";
  channelId: string;
  platform: Platform;
  channelName: string;
  channelUsername: string;
  author: string;
  text: string;
  direction: "inbound" | "outbound";
  platformPostId: string | null;
  parentId: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function UnifiedInboxPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [typeFilter, setTypeFilter] = useState<"all" | "comment" | "dm">("all");
  const [platformFilter, setPlatformFilter] = useState<"all" | Platform>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadInbox = async () => {
    try {
      const params = new URLSearchParams({ type: typeFilter, platform: platformFilter });
      const res = await fetch(`/api/inbox?${params.toString()}`);
      const data = await res.json();
      const nextItems: InboxItem[] = data.items || [];
      setItems(nextItems);
      setUnreadCount(data.unreadCount || 0);
      if (nextItems.length > 0 && (!selectedId || !nextItems.some((i) => i.id === selectedId))) {
        setSelectedId(nextItems[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInbox();
  }, [typeFilter, platformFilter]);

  const selected = items.find((i) => i.id === selectedId) || null;

  const handleSelectItem = async (item: InboxItem) => {
    setSelectedId(item.id);
    if (item.kind === "dm" && !item.isRead) {
      await fetch("/api/inbox", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: item.id }),
      });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  };

  const handleSyncComments = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/inbox/sync", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast({
          title: "Komentar disinkronkan",
          description: `${data.imported ?? 0} komentar baru diambil dari platform.`,
          variant: "success",
        });
        await loadInbox();
      } else {
        toast({
          title: "Gagal sinkronisasi",
          description: data.error || "Tidak dapat mengambil komentar dari platform.",
          variant: "error",
        });
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !replyText.trim()) return;
    setSending(true);
    try {
      const res = await fetch("/api/inbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: selected.kind,
          channelId: selected.channelId,
          platformPostId: selected.platformPostId,
          parentId: selected.id,
          recipient: selected.author,
          text: replyText.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Reply failed", description: data.error, variant: "error" });
        return;
      }
      setReplyText("");
      toast({
        title: selected.kind === "comment" ? "Comment reply posted" : "DM sent",
        variant: "success",
      });
      await loadInbox();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">Unified Inbox</h1>
            {unreadCount > 0 && <Badge>{unreadCount} unread</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Reply to comments and direct messages across all connected channels from one stream.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadInbox()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
          <Button size="sm" onClick={() => void handleSyncComments()} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync Comments"}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: "all", label: "All Activity" },
            { key: "comment", label: "Comments" },
            { key: "dm", label: "Direct Messages" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTypeFilter(tab.key as "all" | "comment" | "dm")}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                typeFilter === tab.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value as "all" | Platform)}
          className="h-8 w-44 text-xs"
        >
          <option value="all">All Platforms</option>
          <option value="instagram">Instagram</option>
          <option value="facebook">Facebook</option>
          <option value="threads">Threads</option>
          <option value="youtube">YouTube</option>
          <option value="tiktok">TikTok</option>
        </Select>
      </div>

      {/* 2-Pane Master Detail */}
      <div className="grid min-h-[460px] grid-cols-1 overflow-hidden rounded-xl border bg-card lg:grid-cols-12">
        {/* Left List */}
        <div className="divide-y border-b lg:col-span-5 lg:border-b-0 lg:border-r">
          {loading ? (
            <div className="p-6 text-xs text-muted-foreground">Loading inbox...</div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 text-center">
              <Inbox className="h-8 w-8 text-muted-foreground/50" />
              <p className="mt-2 text-sm font-semibold">Inbox is clear</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Klik &quot;Sync Comments&quot; untuk mengambil komentar terbaru dari postingan yang
                sudah terbit.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const active = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleSelectItem(item)}
                  className={`flex w-full items-start gap-3 p-4 text-left transition-colors ${
                    active ? "bg-accent/60" : "hover:bg-secondary/40"
                  }`}
                >
                  <PlatformIcon platform={item.platform} className="mt-0.5 h-7 w-7" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate text-xs font-semibold">
                        {!item.isRead && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                        )}
                        {item.author}
                      </span>
                      <Badge variant="outline" className="px-1.5 py-0 text-[10px] uppercase">
                        {item.kind === "dm" ? "DM" : "Comment"}
                      </Badge>
                    </div>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{item.text}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {item.channelName} · {formatDateTime(item.createdAt)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail + Reply */}
        <div className="flex flex-col justify-between p-5 lg:col-span-7">
          {!selected ? (
            <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
              Select a conversation to view details and reply.
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2.5">
                    <PlatformIcon platform={selected.platform} className="h-8 w-8" />
                    <div>
                      <p className="text-sm font-semibold">{selected.author}</p>
                      <p className="text-xs text-muted-foreground">
                        {selected.channelName} (@{selected.channelUsername})
                      </p>
                    </div>
                  </div>
                  <Badge variant={selected.kind === "dm" ? "default" : "secondary"}>
                    {selected.kind === "dm" ? (
                      <Mail className="h-3 w-3" />
                    ) : (
                      <MessageSquare className="h-3 w-3" />
                    )}
                    {selected.kind === "dm" ? "Direct Message" : "Post Comment"}
                  </Badge>
                </div>

                <div className="rounded-xl border bg-background p-4">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {selected.text}
                  </p>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {selected.direction === "outbound" ? "Sent" : "Received"}{" "}
                    {formatDateTime(selected.createdAt)}
                    {selected.platformPostId ? ` · Post ${selected.platformPostId}` : ""}
                  </p>
                </div>
              </div>

              <form onSubmit={handleReply} className="mt-6 space-y-3 border-t pt-4">
                <label className="text-xs font-medium">
                  Reply as @{selected.channelUsername}
                </label>
                <Textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    selected.kind === "comment"
                      ? "Write a public comment reply..."
                      : "Write a direct message reply..."
                  }
                  required
                />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={sending || !replyText.trim()}>
                    <Send className="h-3.5 w-3.5" />
                    {sending ? "Sending..." : "Send Reply"}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
