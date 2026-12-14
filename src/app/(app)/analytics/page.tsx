"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Clock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/input";
import { PlatformIcon } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import type { Platform } from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

interface AnalyticsPayload {
  summary: {
    totalFollowers: number;
    totalReach: number;
    totalImpressions: number;
    totalEngagement: number;
    avgEngagementRate: number;
  };
  dailySeries: Array<{
    date: string;
    reach: number;
    impressions: number;
    engagement: number;
    views: number;
  }>;
  channelSummaries: Array<{
    channelId: string;
    platform: Platform;
    displayName: string;
    username: string;
    followers: number;
    reach: number;
    impressions: number;
    engagement: number;
    views: number;
    engagementRate: number;
  }>;
  topPosts: Array<{
    id: string;
    caption: string;
    publishedAt: string | null;
    platforms: Platform[];
    reach: number;
    impressions: number;
    likes: number;
    comments: number;
    views: number;
  }>;
  bestTimes: Array<{ day: string; window: string; uplift: string }>;
}

function fmtNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export default function AnalyticsPage() {
  const { toast } = useToast();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [days, setDays] = useState("14");
  const [channelId, setChannelId] = useState("all");
  const [metricKey, setMetricKey] = useState<"reach" | "impressions" | "engagement">("reach");
  const [syncing, setSyncing] = useState(false);

  const loadAnalytics = async () => {
    const params = new URLSearchParams({ days });
    if (channelId !== "all") params.set("channelId", channelId);
    const res = await fetch(`/api/analytics?${params.toString()}`);
    if (res.ok) {
      setData(await res.json());
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, [days, channelId]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/analytics/sync", { method: "POST" });
      const payload = await res.json().catch(() => ({}));
      if (res.ok) {
        toast({
          title: "Metrics synced from platform APIs",
          description: `Synced ${payload.syncedChannels ?? 0} channels & ${payload.syncedPosts ?? 0} posts.`,
          variant: "success",
        });
        await loadAnalytics();
      } else {
        toast({
          title: "Metrics sync failed",
          description: payload.error || "Unable to fetch metrics from platform APIs",
          variant: "error",
        });
      }
    } finally {
      setSyncing(false);
    }
  };

  const maxBar = data
    ? Math.max(1, ...data.dailySeries.map((d) => d[metricKey]))
    : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track follower growth, reach, engagement rate, and top-performing posts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="h-8 w-32 text-xs"
          >
            <option value="7">Last 7 days</option>
            <option value="14">Last 14 days</option>
            <option value="30">Last 30 days</option>
          </Select>
          <Select
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            className="h-8 w-44 text-xs"
          >
            <option value="all">All Channels</option>
            {data?.channelSummaries.map((c) => (
              <option key={c.channelId} value={c.channelId}>
                {c.displayName} ({c.platform})
              </option>
            ))}
          </Select>
          <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync Metrics"}
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Total Followers</p>
          <p className="mt-2 text-2xl font-bold">
            {data ? fmtNum(data.summary.totalFollowers) : "—"}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Total Reach</p>
          <p className="mt-2 text-2xl font-bold">
            {data ? fmtNum(data.summary.totalReach) : "—"}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Impressions</p>
          <p className="mt-2 text-2xl font-bold">
            {data ? fmtNum(data.summary.totalImpressions) : "—"}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Avg Engagement Rate</p>
          <p className="mt-2 text-2xl font-bold text-primary">
            {data ? `${data.summary.avgEngagementRate}%` : "—"}
          </p>
        </div>
      </div>

      {/* Chart + Best Time to Post */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border bg-card p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Daily Performance</h2>
              <p className="text-xs text-muted-foreground">
                Hover bars to inspect daily totals
              </p>
            </div>
            <div className="inline-flex rounded-lg border bg-background p-0.5 text-xs">
              {(["reach", "impressions", "engagement"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMetricKey(k)}
                  className={`rounded-md px-2.5 py-1 capitalize ${
                    metricKey === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 flex h-48 items-end gap-2 border-b pb-2">
            {!data || data.dailySeries.length === 0 ? (
              <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                No metric snapshots yet — click &quot;Sync Metrics&quot; above.
              </div>
            ) : (
              data.dailySeries.map((day) => {
                const val = day[metricKey];
                const pct = Math.max(6, Math.round((val / maxBar) * 100));
                return (
                  <div
                    key={day.date}
                    className="group relative flex flex-1 flex-col items-center gap-1.5"
                    title={`${day.date}: ${val.toLocaleString()} ${metricKey}`}
                  >
                    <div
                      className="w-full rounded-t-md bg-primary/80 transition-colors group-hover:bg-primary"
                      style={{ height: `${pct}%` }}
                    />
                    <span className="hidden text-[10px] text-muted-foreground sm:block">
                      {day.date.slice(5)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-xl border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Best Times to Post</h2>
          </div>
          <div className="space-y-2.5">
            {!data || data.bestTimes.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum cukup data performa post asli untuk menghitung jam posting terbaik. Publish
                minimal 2 post lalu klik &quot;Sync Metrics&quot;.
              </p>
            ) : (
              data.bestTimes.map((bt) => (
                <div
                  key={`${bt.day}-${bt.window}`}
                  className="flex items-center justify-between rounded-lg border bg-background px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                    <div>
                      <p className="font-semibold">{bt.day}</p>
                      <p className="text-[11px] text-muted-foreground">{bt.window}</p>
                    </div>
                  </div>
                  <Badge variant="success">{bt.uplift}</Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Channel Comparison + Top Posts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border bg-card">
          <div className="border-b px-5 py-4">
            <h2 className="text-sm font-semibold">Channel Breakdown</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-secondary/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Channel</th>
                  <th className="px-4 py-2.5">Followers</th>
                  <th className="px-4 py-2.5">Reach</th>
                  <th className="px-4 py-2.5">Eng. Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.channelSummaries.map((c) => (
                  <tr key={c.channelId}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <PlatformIcon platform={c.platform} className="h-5 w-5" />
                        <span className="font-medium">{c.displayName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">{fmtNum(c.followers)}</td>
                    <td className="px-4 py-3">{fmtNum(c.reach)}</td>
                    <td className="px-4 py-3 font-semibold text-primary">
                      {c.engagementRate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border bg-card">
          <div className="border-b px-5 py-4">
            <h2 className="text-sm font-semibold">Top Performing Posts</h2>
          </div>
          <div className="divide-y">
            {!data || data.topPosts.length === 0 ? (
              <div className="p-6 text-xs text-muted-foreground">
                No published posts tracked yet.
              </div>
            ) : (
              data.topPosts.map((p) => (
                <div key={p.id} className="flex items-start justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="line-clamp-2 text-xs font-medium text-foreground">
                      {p.caption}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateTime(p.publishedAt)} · {p.likes} likes · {p.comments} comments
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-bold">{fmtNum(p.reach)}</p>
                    <p className="text-[10px] text-muted-foreground">reach</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
