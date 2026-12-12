import Link from "next/link";
import {
  PenSquare,
  Radio,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ArrowUpRight,
  Clock,
} from "lucide-react";
import { getSessionFromCookies } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PlatformIcon } from "@/components/platforms/PlatformBadge";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSessionFromCookies();
  if (!session) return null;

  const [channels, posts] = await Promise.all([
    store.listChannels(session.workspace.id),
    store.listPosts(session.workspace.id),
  ]);

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const scheduledToday = posts.filter(
    (p) =>
      (p.status === "scheduled" || p.status === "queued") &&
      p.scheduledAt?.slice(0, 10) === todayStr
  );

  const publishedThisWeek = posts.filter(
    (p) =>
      p.status === "published" &&
      p.publishedAt &&
      new Date(p.publishedAt) >= weekAgo
  );

  const failedPosts = posts.filter((p) => p.status === "failed");
  const pendingApprovalPosts = posts.filter((p) => p.status === "pending_approval");

  const upcomingPosts = posts
    .filter((p) => p.status === "scheduled" || p.status === "queued")
    .sort((a, b) => (a.scheduledAt || "").localeCompare(b.scheduledAt || ""))
    .slice(0, 6);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {session.workspace.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Overview of your connected channels, publishing queue, and recent delivery status.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/channels">
            <Button variant="outline">
              <Radio className="h-4 w-4" />
              Connect Channel
            </Button>
          </Link>
          <Link href="/create">
            <Button>
              <PenSquare className="h-4 w-4" />
              Create Post
            </Button>
          </Link>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Connected Channels</span>
            <Radio className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight">{channels.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {channels.filter((c) => c.status === "connected").length} active ·{" "}
            {channels.filter((c) => c.status !== "connected").length} need attention
          </p>
        </div>

        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Scheduled Today</span>
            <CalendarClock className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight">{scheduledToday.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Timezone: {session.user.timezone}
          </p>
        </div>

        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Published This Week</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight">{publishedThisWeek.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">Across all 5 platforms</p>
        </div>

        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Failed Posts</span>
            <AlertTriangle
              className={`h-4 w-4 ${failedPosts.length > 0 ? "text-destructive" : "text-muted-foreground"}`}
            />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight">{failedPosts.length}</p>
          <Link
            href="/queue?filter=failed"
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            {failedPosts.length > 0 ? "Review & retry" : "All clear"}
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Upcoming Scheduled & Queued Posts */}
        <div className="rounded-xl border bg-card lg:col-span-2">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <h2 className="text-base font-semibold">Upcoming Scheduled Posts</h2>
              <p className="text-xs text-muted-foreground">
                Next posts in your queue and calendar
              </p>
            </div>
            <Link href="/queue">
              <Button variant="ghost" size="sm">
                View Queue
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>

          {upcomingPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <Clock className="h-9 w-9 text-muted-foreground/50" />
              <h3 className="mt-3 text-sm font-semibold">No upcoming posts</h3>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Draft a post once and schedule it across your connected channels or add it to your queue.
              </p>
              <Link href="/create" className="mt-4">
                <Button size="sm">
                  <PenSquare className="h-3.5 w-3.5" />
                  Create your first post
                </Button>
              </Link>
            </div>
          ) : (
            <div className="divide-y">
              {upcomingPosts.map((post) => (
                <div
                  key={post.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={post.status === "queued" ? "default" : "secondary"}>
                        {post.status}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(post.scheduledAt, session.user.timezone)}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-sm text-foreground">
                      {post.caption || "(No caption)"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {post.postChannels.map((pc) =>
                      pc.channel ? (
                        <PlatformIcon key={pc.id} platform={pc.channel.platform} />
                      ) : null
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Connected Channels + Attention Needed */}
        <div className="space-y-6">
          <div className="rounded-xl border bg-card">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="text-base font-semibold">Channels</h2>
              <Link href="/channels" className="text-xs font-medium text-primary hover:underline">
                Manage
              </Link>
            </div>
            {channels.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-sm font-medium">No channels connected</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Connect Instagram, Facebook, Threads, YouTube, or TikTok.
                </p>
                <Link href="/channels" className="mt-3 inline-block">
                  <Button size="sm">Connect Channel</Button>
                </Link>
              </div>
            ) : (
              <div className="divide-y">
                {channels.map((ch) => (
                  <div key={ch.id} className="flex items-center justify-between px-5 py-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PlatformIcon platform={ch.platform} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{ch.displayName}</p>
                        <p className="truncate text-xs text-muted-foreground">@{ch.username}</p>
                      </div>
                    </div>
                    <Badge
                      variant={
                        ch.status === "connected"
                          ? "success"
                          : ch.status === "expired"
                          ? "warning"
                          : "destructive"
                      }
                    >
                      {ch.status === "connected"
                        ? "Connected"
                        : ch.status === "expired"
                        ? "Expired"
                        : "Reconnect"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>

          {pendingApprovalPosts.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5">
              <div className="flex items-center justify-between text-sm font-semibold text-amber-800 dark:text-amber-200">
                <span>{pendingApprovalPosts.length} awaiting approval</span>
                <Badge variant="warning">Review</Badge>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                {pendingApprovalPosts[0].caption}
              </p>
              <Link href="/settings/team" className="mt-3 inline-block">
                <Button size="sm" variant="outline">
                  Review Approvals
                </Button>
              </Link>
            </div>
          )}

          {failedPosts.length > 0 && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-300">
                <AlertTriangle className="h-4 w-4" />
                {failedPosts.length} post{failedPosts.length > 1 ? "s" : ""} need attention
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {failedPosts[0].postChannels.find((pc) => pc.errorMessage)?.errorMessage ||
                  "Publishing failed. Review error details and retry."}
              </p>
              <Link href="/queue" className="mt-3 inline-block">
                <Button size="sm" variant="outline">
                  Inspect & Retry
                </Button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
