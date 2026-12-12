"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, PenSquare, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PlatformIcon } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import type { PostWithRelations } from "@/lib/db/types";

function startOfWeek(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

function toDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function CalendarPage() {
  const { toast } = useToast();
  const [posts, setPosts] = useState<PostWithRelations[]>([]);
  const [view, setView] = useState<"month" | "week">("month");
  const [cursor, setCursor] = useState(() => new Date());
  const [dragPostId, setDragPostId] = useState<string | null>(null);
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

  const days = useMemo(() => {
    if (view === "week") {
      const start = startOfWeek(cursor);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }

    const firstOfMonth = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const gridStart = startOfWeek(firstOfMonth);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      return d;
    });
  }, [cursor, view]);

  const navigate = (delta: number) => {
    const next = new Date(cursor);
    if (view === "week") {
      next.setDate(next.getDate() + delta * 7);
    } else {
      next.setMonth(next.getMonth() + delta);
    }
    setCursor(next);
  };

  const handleDropOnDay = async (targetDay: Date) => {
    if (!dragPostId) return;
    const post = posts.find((p) => p.id === dragPostId);
    setDragPostId(null);
    if (!post) return;

    const existingDate = post.scheduledAt ? new Date(post.scheduledAt) : new Date();
    const updated = new Date(targetDay);
    updated.setHours(existingDate.getHours() || 9, existingDate.getMinutes() || 0, 0, 0);

    const nextStatus = post.status === "draft" ? "scheduled" : post.status;
    const res = await fetch(`/api/posts/${post.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scheduledAt: updated.toISOString(),
        status: nextStatus === "published" || nextStatus === "failed" || nextStatus === "publishing" ? undefined : nextStatus,
      }),
    });

    if (res.ok) {
      toast({
        title: "Post rescheduled",
        description: `Moved to ${targetDay.toLocaleDateString()}`,
        variant: "success",
      });
      await loadPosts();
    } else {
      toast({ title: "Failed to reschedule post", variant: "error" });
    }
  };

  const headerLabel =
    view === "month"
      ? cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" })
      : `Week of ${days[0].toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Content Calendar</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Drag and drop scheduled or queued posts across dates to reschedule.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border bg-card p-1">
            <button
              type="button"
              onClick={() => setView("month")}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                view === "month" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setView("week")}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                view === "week" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              Week
            </button>
          </div>
          <Link href="/create">
            <Button size="sm">
              <PenSquare className="h-3.5 w-3.5" />
              New Post
            </Button>
          </Link>
        </div>
      </div>

      <div className="rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">{headerLabel}</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setCursor(new Date())}>
              Today
            </Button>
            <Button size="icon" variant="outline" onClick={() => navigate(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="outline" onClick={() => navigate(1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Weekday header */}
        <div className="grid grid-cols-7 border-b bg-secondary/40 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>

        {loading ? (
          <div className="p-8 text-sm text-muted-foreground">Loading calendar...</div>
        ) : (
          <div className="grid grid-cols-7 divide-x divide-y">
            {days.map((day) => {
              const key = toDayKey(day);
              const isCurrentMonth = day.getMonth() === cursor.getMonth();
              const isToday = key === toDayKey(new Date());
              const dayPosts = posts.filter((p) => {
                const ref = p.scheduledAt || p.publishedAt || p.createdAt;
                return toDayKey(new Date(ref)) === key;
              });

              return (
                <div
                  key={key}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => void handleDropOnDay(day)}
                  className={`min-h-[125px] p-2 transition-colors ${
                    !isCurrentMonth && view === "month" ? "bg-muted/30 text-muted-foreground" : ""
                  } ${dragPostId ? "hover:bg-accent/50" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                        isToday ? "bg-primary text-primary-foreground" : ""
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </div>

                  <div className="mt-1.5 space-y-1.5">
                    {dayPosts.map((post) => (
                      <div
                        key={post.id}
                        draggable={post.status !== "published"}
                        onDragStart={() => setDragPostId(post.id)}
                        className="cursor-grab rounded-lg border bg-background p-1.5 text-[11px] shadow-sm active:cursor-grabbing"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <Badge
                            variant={
                              post.status === "published"
                                ? "success"
                                : post.status === "failed"
                                ? "destructive"
                                : post.status === "queued"
                                ? "default"
                                : "secondary"
                            }
                            className="px-1.5 py-0 text-[9px]"
                          >
                            {post.status}
                          </Badge>
                          <div className="flex -space-x-1">
                            {post.postChannels.slice(0, 3).map((pc) =>
                              pc.channel ? (
                                <PlatformIcon
                                  key={pc.id}
                                  platform={pc.channel.platform}
                                  className="h-4 w-4 text-[8px]"
                                />
                              ) : null
                            )}
                          </div>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-foreground">
                          {post.caption || "(No caption)"}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
