import { NextRequest } from "next/server";
import { assertChannelAllowed, authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "analytics:read");
  if ("response" in auth) return auth.response;

  const days = Number(request.nextUrl.searchParams.get("days") || "14");
  const channelId =
    request.nextUrl.searchParams.get("channel_id") ||
    request.nextUrl.searchParams.get("channelId") ||
    undefined;

  if (channelId) {
    const forbidden = await assertChannelAllowed(auth.ctx, channelId);
    if (forbidden) return forbidden;
  }

  const allowedIds = auth.ctx.apiKey.allowedChannelIds || [];
  const [allChannels, rawChannelMetrics, postMetrics, posts] = await Promise.all([
    store.listChannels(auth.ctx.workspaceId),
    store.listChannelMetrics(auth.ctx.workspaceId, channelId),
    store.listPostMetrics(auth.ctx.workspaceId),
    store.listPosts(auth.ctx.workspaceId, { status: "published" }),
  ]);

  const channels =
    allowedIds.length > 0
      ? allChannels.filter((c) => allowedIds.includes(c.id))
      : allChannels;
  const visibleIds = new Set(channels.map((c) => c.id));

  const cutoffMs = Date.now() - Math.max(1, Math.min(90, days)) * 24 * 60 * 60 * 1000;
  const filteredMetrics = rawChannelMetrics.filter(
    (m) =>
      visibleIds.has(m.channelId) && new Date(m.collectedAt).getTime() >= cutoffMs
  );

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
  const daily_series = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const channel_summaries = channels
    .filter((c) => !channelId || c.id === channelId)
    .map((ch) => {
      const rows = filteredMetrics.filter((m) => m.channelId === ch.id);
      const latest = rows[rows.length - 1];
      const reach = rows.reduce((s, r) => s + r.reach, 0);
      const impressions = rows.reduce((s, r) => s + r.impressions, 0);
      const engagement = rows.reduce((s, r) => s + r.engagement, 0);
      const views = rows.reduce((s, r) => s + r.views, 0);
      return {
        channel_id: ch.id,
        platform: ch.platform,
        display_name: ch.displayName,
        username: ch.username,
        followers: latest?.followers || ch.metadata.followersCount || 0,
        reach,
        impressions,
        engagement,
        views,
        engagement_rate: reach > 0 ? Number(((engagement / reach) * 100).toFixed(2)) : 0,
      };
    });

  const totalFollowers = channel_summaries.reduce((s, c) => s + c.followers, 0);
  const totalReach = channel_summaries.reduce((s, c) => s + c.reach, 0);
  const totalImpressions = channel_summaries.reduce((s, c) => s + c.impressions, 0);
  const totalEngagement = channel_summaries.reduce((s, c) => s + c.engagement, 0);
  const avgEngagementRate =
    totalReach > 0 ? Number(((totalEngagement / totalReach) * 100).toFixed(2)) : 0;

  const metricByPc = new Map(postMetrics.map((m) => [m.postChannelId, m]));
  const top_posts = posts
    .filter((p) => p.postChannels.some((pc) => visibleIds.has(pc.channelId)))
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
        content_type: p.contentType,
        published_at: p.publishedAt,
        platforms: p.postChannels.map((pc) => pc.channel?.platform).filter(Boolean),
        ...stats,
      };
    })
    .sort((a, b) => b.reach - a.reach)
    .slice(0, 6);

  return auth.ctx.respondSuccess({
    summary: {
      total_followers: totalFollowers,
      total_reach: totalReach,
      total_impressions: totalImpressions,
      total_engagement: totalEngagement,
      avg_engagement_rate: avgEngagementRate,
    },
    daily_series,
    channel_summaries,
    top_posts,
  });
}
