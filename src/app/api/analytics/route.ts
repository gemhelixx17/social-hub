import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const days = Number(request.nextUrl.searchParams.get("days") || "14");
  const channelId = request.nextUrl.searchParams.get("channelId") || undefined;

  const [channels, rawChannelMetrics, postMetrics, posts] = await Promise.all([
    store.listChannels(auth.session.workspace.id),
    store.listChannelMetrics(auth.session.workspace.id, channelId),
    store.listPostMetrics(auth.session.workspace.id),
    store.listPosts(auth.session.workspace.id, { status: "published" }),
  ]);

  const cutoffMs = Date.now() - Math.max(1, Math.min(90, days)) * 24 * 60 * 60 * 1000;
  const filteredMetrics = rawChannelMetrics.filter(
    (m) => new Date(m.collectedAt).getTime() >= cutoffMs
  );

  // Aggregate daily series
  const dailyMap = new Map<
    string,
    { date: string; reach: number; impressions: number; engagement: number; views: number }
  >();
  for (const m of filteredMetrics) {
    const day = m.collectedAt.slice(0, 10);
    const curr = dailyMap.get(day) || {
      date: day,
      reach: 0,
      impressions: 0,
      engagement: 0,
      views: 0,
    };
    curr.reach += m.reach;
    curr.impressions += m.impressions;
    curr.engagement += m.engagement;
    curr.views += m.views;
    dailyMap.set(day, curr);
  }
  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Per-channel summary
  const channelSummaries = channels
    .filter((c) => !channelId || c.id === channelId)
    .map((ch) => {
      const rows = filteredMetrics.filter((m) => m.channelId === ch.id);
      const latest = rows[rows.length - 1];
      const reach = rows.reduce((s, r) => s + r.reach, 0);
      const impressions = rows.reduce((s, r) => s + r.impressions, 0);
      const engagement = rows.reduce((s, r) => s + r.engagement, 0);
      const views = rows.reduce((s, r) => s + r.views, 0);
      return {
        channelId: ch.id,
        platform: ch.platform,
        displayName: ch.displayName,
        username: ch.username,
        followers: latest?.followers || ch.metadata.followersCount || 0,
        reach,
        impressions,
        engagement,
        views,
        engagementRate: reach > 0 ? Number(((engagement / reach) * 100).toFixed(2)) : 0,
      };
    });

  const totalFollowers = channelSummaries.reduce((s, c) => s + c.followers, 0);
  const totalReach = channelSummaries.reduce((s, c) => s + c.reach, 0);
  const totalImpressions = channelSummaries.reduce((s, c) => s + c.impressions, 0);
  const totalEngagement = channelSummaries.reduce((s, c) => s + c.engagement, 0);
  const avgEngagementRate =
    totalReach > 0 ? Number(((totalEngagement / totalReach) * 100).toFixed(2)) : 0;

  // Hydrate top posts with metrics
  const metricByPc = new Map(postMetrics.map((m) => [m.postChannelId, m]));
  const topPosts = posts
    .map((p) => {
      const stats = p.postChannels.reduce(
        (acc, pc) => {
          const pm = metricByPc.get(pc.id);
          if (pm) {
            acc.reach += pm.reach;
            acc.impressions += pm.impressions;
            acc.likes += pm.likes;
            acc.comments += pm.comments;
            acc.views += pm.views;
          }
          return acc;
        },
        { reach: 0, impressions: 0, likes: 0, comments: 0, views: 0 }
      );
      return {
        id: p.id,
        caption: p.caption,
        publishedAt: p.publishedAt,
        platforms: p.postChannels.map((pc) => pc.channel?.platform).filter(Boolean),
        ...stats,
      };
    })
    .sort((a, b) => b.reach - a.reach)
    .slice(0, 6);

  return NextResponse.json({
    summary: {
      totalFollowers,
      totalReach,
      totalImpressions,
      totalEngagement,
      avgEngagementRate,
    },
    dailySeries,
    channelSummaries,
    topPosts,
    bestTimes: [
      { day: "Tuesday", window: "13:00 – 15:00", uplift: "+28% reach" },
      { day: "Thursday", window: "19:00 – 20:30", uplift: "+34% engagement" },
      { day: "Saturday", window: "09:30 – 11:00", uplift: "+19% views" },
    ],
  });
}
