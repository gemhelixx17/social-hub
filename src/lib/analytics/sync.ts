import { prisma } from "@/lib/db/prisma";
import type { ChannelMetadata, PostMetricRecord, PostWithRelations } from "@/lib/db/types";
import { decryptSecret } from "@/lib/security/crypto";

const META_GRAPH = "https://graph.facebook.com/v21.0";
const IG_GRAPH = "https://graph.instagram.com/v21.0";
const THREADS_GRAPH = "https://graph.threads.net/v1.0";
const YT_API = "https://www.googleapis.com/youtube/v3";
const TIKTOK_API = "https://open.tiktokapis.com/v2";

interface ChannelMetricSnapshot {
  followers: number;
  reach: number;
  impressions: number;
  engagement: number;
  clicks: number;
  views: number;
}

interface PostMetricSnapshot {
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  views: number;
  clicks: number;
}

function lastInsightValue(entry?: { values?: Array<{ value?: unknown }>; total_value?: { value?: number } }): number {
  if (!entry) return 0;
  if (typeof entry.total_value?.value === "number") return entry.total_value.value;
  const vals = entry.values || [];
  for (let i = vals.length - 1; i >= 0; i--) {
    const v = vals[i]?.value;
    if (typeof v === "number") return v;
  }
  return 0;
}

async function safeJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function fetchFacebookChannelMetrics(
  pageId: string,
  accessToken: string
): Promise<ChannelMetricSnapshot> {
  let followers = 0;
  let reach = 0;
  let impressions = 0;
  let engagement = 0;
  let views = 0;

  const pageRes = await fetch(
    `${META_GRAPH}/${encodeURIComponent(pageId)}?fields=followers_count,fan_count&access_token=${encodeURIComponent(
      accessToken
    )}`
  );
  const pageJson = await safeJson(pageRes);
  if (pageRes.ok && pageJson) {
    followers = Number(pageJson.followers_count ?? pageJson.fan_count ?? 0) || 0;
  }

  const insightsRes = await fetch(
    `${META_GRAPH}/${encodeURIComponent(
      pageId
    )}/insights?metric=page_impressions_unique,page_impressions,page_post_engagements,page_views_total&period=day&access_token=${encodeURIComponent(
      accessToken
    )}`
  );
  const insightsJson = await safeJson(insightsRes);
  if (insightsRes.ok && Array.isArray(insightsJson?.data)) {
    const list = insightsJson.data as Array<{
      name?: string;
      values?: Array<{ value?: unknown }>;
      total_value?: { value?: number };
    }>;
    for (const item of list) {
      const val = lastInsightValue(item);
      if (item.name === "page_impressions_unique") reach = val;
      if (item.name === "page_impressions") impressions = val;
      if (item.name === "page_post_engagements") engagement = val;
      if (item.name === "page_views_total") views = val;
    }
  }

  return { followers, reach, impressions, engagement, clicks: 0, views };
}

async function fetchFacebookPostMetrics(
  platformPostId: string,
  accessToken: string
): Promise<PostMetricSnapshot | null> {
  const res = await fetch(
    `${META_GRAPH}/${encodeURIComponent(
      platformPostId
    )}?fields=likes.summary(true),comments.summary(true),shares&access_token=${encodeURIComponent(
      accessToken
    )}`
  );
  const json = await safeJson(res);
  if (!res.ok || !json) return null;

  const likes = Number(
    (json.likes as { summary?: { total_count?: number } } | undefined)?.summary?.total_count ?? 0
  );
  const comments = Number(
    (json.comments as { summary?: { total_count?: number } } | undefined)?.summary?.total_count ?? 0
  );
  const shares = Number((json.shares as { count?: number } | undefined)?.count ?? 0);

  let reach = 0;
  let impressions = 0;
  let clicks = 0;

  const insRes = await fetch(
    `${META_GRAPH}/${encodeURIComponent(
      platformPostId
    )}/insights?metric=post_impressions_unique,post_impressions,post_clicks&access_token=${encodeURIComponent(
      accessToken
    )}`
  );
  const insJson = await safeJson(insRes);
  if (insRes.ok && Array.isArray(insJson?.data)) {
    for (const item of insJson.data as Array<{
      name?: string;
      values?: Array<{ value?: unknown }>;
    }>) {
      const val = lastInsightValue(item);
      if (item.name === "post_impressions_unique") reach = val;
      if (item.name === "post_impressions") impressions = val;
      if (item.name === "post_clicks") clicks = val;
    }
  }

  return { reach, impressions, likes, comments, shares, views: impressions, clicks };
}

async function fetchInstagramChannelMetrics(
  targetNode: string,
  graphBase: string,
  accessToken: string
): Promise<ChannelMetricSnapshot> {
  let followers = 0;
  let reach = 0;
  let impressions = 0;
  let views = 0;

  const profileRes = await fetch(
    `${graphBase}/${encodeURIComponent(
      targetNode
    )}?fields=followers_count&access_token=${encodeURIComponent(accessToken)}`
  );
  const profileJson = await safeJson(profileRes);
  if (profileRes.ok && profileJson) {
    followers = Number(profileJson.followers_count ?? 0) || 0;
  }

  const insRes = await fetch(
    `${graphBase}/${encodeURIComponent(
      targetNode
    )}/insights?metric=reach,impressions,profile_views&period=day&access_token=${encodeURIComponent(
      accessToken
    )}`
  );
  const insJson = await safeJson(insRes);
  if (insRes.ok && Array.isArray(insJson?.data)) {
    for (const item of insJson.data as Array<{
      name?: string;
      values?: Array<{ value?: unknown }>;
      total_value?: { value?: number };
    }>) {
      const val = lastInsightValue(item);
      if (item.name === "reach") reach = val;
      if (item.name === "impressions") impressions = val;
      if (item.name === "profile_views") views = val;
    }
  }

  return { followers, reach, impressions, engagement: 0, clicks: 0, views };
}

async function fetchInstagramPostMetrics(
  platformPostId: string,
  graphBase: string,
  accessToken: string
): Promise<PostMetricSnapshot | null> {
  const res = await fetch(
    `${graphBase}/${encodeURIComponent(
      platformPostId
    )}?fields=like_count,comments_count&access_token=${encodeURIComponent(accessToken)}`
  );
  const json = await safeJson(res);
  if (!res.ok || !json) return null;

  const likes = Number(json.like_count ?? 0) || 0;
  const comments = Number(json.comments_count ?? 0) || 0;
  let reach = 0;
  let impressions = 0;
  let shares = 0;
  let views = 0;

  const insRes = await fetch(
    `${graphBase}/${encodeURIComponent(
      platformPostId
    )}/insights?metric=reach,impressions,shares,views&access_token=${encodeURIComponent(
      accessToken
    )}`
  );
  const insJson = await safeJson(insRes);
  if (insRes.ok && Array.isArray(insJson?.data)) {
    for (const item of insJson.data as Array<{
      name?: string;
      values?: Array<{ value?: unknown }>;
    }>) {
      const val = lastInsightValue(item);
      if (item.name === "reach") reach = val;
      if (item.name === "impressions") impressions = val;
      if (item.name === "shares") shares = val;
      if (item.name === "views") views = val;
    }
  }

  return { reach, impressions, likes, comments, shares, views, clicks: 0 };
}

async function fetchThreadsChannelMetrics(
  userId: string,
  accessToken: string
): Promise<ChannelMetricSnapshot> {
  let followers = 0;
  let views = 0;
  let engagement = 0;

  const insRes = await fetch(
    `${THREADS_GRAPH}/${encodeURIComponent(
      userId
    )}/threads_insights?metric=views,likes,replies,reposts,quotes,followers_count&access_token=${encodeURIComponent(
      accessToken
    )}`
  );
  const insJson = await safeJson(insRes);
  if (insRes.ok && Array.isArray(insJson?.data)) {
    for (const item of insJson.data as Array<{
      name?: string;
      values?: Array<{ value?: unknown }>;
      total_value?: { value?: number };
    }>) {
      const val = lastInsightValue(item);
      if (item.name === "followers_count") followers = val;
      if (item.name === "views") views = val;
      if (
        item.name === "likes" ||
        item.name === "replies" ||
        item.name === "reposts" ||
        item.name === "quotes"
      ) {
        engagement += val;
      }
    }
  }

  return { followers, reach: views, impressions: views, engagement, clicks: 0, views };
}

async function fetchThreadsPostMetrics(
  platformPostId: string,
  accessToken: string
): Promise<PostMetricSnapshot | null> {
  const insRes = await fetch(
    `${THREADS_GRAPH}/${encodeURIComponent(
      platformPostId
    )}/insights?metric=views,likes,replies,reposts,quotes&access_token=${encodeURIComponent(
      accessToken
    )}`
  );
  const insJson = await safeJson(insRes);
  if (!insRes.ok || !Array.isArray(insJson?.data)) return null;

  let views = 0;
  let likes = 0;
  let comments = 0;
  let shares = 0;
  for (const item of insJson.data as Array<{
    name?: string;
    values?: Array<{ value?: unknown }>;
  }>) {
    const val = lastInsightValue(item);
    if (item.name === "views") views = val;
    if (item.name === "likes") likes = val;
    if (item.name === "replies") comments = val;
    if (item.name === "reposts" || item.name === "quotes") shares += val;
  }

  return { reach: views, impressions: views, likes, comments, shares, views, clicks: 0 };
}

async function fetchYouTubeChannelMetrics(accessToken: string): Promise<ChannelMetricSnapshot> {
  const res = await fetch(`${YT_API}/channels?part=statistics&mine=true`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = await safeJson(res);
  const items = (json?.items as Array<{ statistics?: Record<string, string> }> | undefined) || [];
  const stats = items[0]?.statistics;
  const followers = Number(stats?.subscriberCount ?? 0) || 0;
  const views = Number(stats?.viewCount ?? 0) || 0;
  return { followers, reach: views, impressions: views, engagement: 0, clicks: 0, views };
}

async function fetchYouTubePostMetrics(
  videoId: string,
  accessToken: string
): Promise<PostMetricSnapshot | null> {
  const res = await fetch(
    `${YT_API}/videos?part=statistics&id=${encodeURIComponent(videoId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const json = await safeJson(res);
  const items = (json?.items as Array<{ statistics?: Record<string, string> }> | undefined) || [];
  const stats = items[0]?.statistics;
  if (!stats) return null;
  const views = Number(stats.viewCount ?? 0) || 0;
  const likes = Number(stats.likeCount ?? 0) || 0;
  const comments = Number(stats.commentCount ?? 0) || 0;
  return { reach: views, impressions: views, likes, comments, shares: 0, views, clicks: 0 };
}

async function fetchTikTokChannelMetrics(accessToken: string): Promise<ChannelMetricSnapshot> {
  const res = await fetch(`${TIKTOK_API}/user/info/?fields=follower_count,likes_count`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = await safeJson(res);
  const user = (json?.data as { user?: { follower_count?: number; likes_count?: number } } | undefined)?.user;
  return {
    followers: Number(user?.follower_count ?? 0) || 0,
    reach: 0,
    impressions: 0,
    engagement: Number(user?.likes_count ?? 0) || 0,
    clicks: 0,
    views: 0,
  };
}

export async function syncRealWorkspaceMetrics(workspaceId: string): Promise<{
  syncedChannels: number;
  syncedPosts: number;
  warnings: string[];
}> {
  const channels = await prisma.channel.findMany({
    where: { workspaceId, status: "connected" },
  });

  const publishedPostChannels = await prisma.postChannel.findMany({
    where: {
      post: { workspaceId },
      status: "published",
      platformPostId: { not: null },
    },
    include: { channel: true },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });

  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  let syncedChannels = 0;
  let syncedPosts = 0;
  const warnings: string[] = [];

  for (const ch of channels) {
    let accessToken: string;
    try {
      accessToken = decryptSecret(ch.accessTokenEncrypted);
    } catch {
      warnings.push(`${ch.displayName}: token tidak dapat didekripsi.`);
      continue;
    }

    const meta = (ch.metadata ?? {}) as ChannelMetadata;
    const chPosts = publishedPostChannels.filter((pc) => pc.channelId === ch.id);

    let postEngSum = 0;
    let postReachSum = 0;
    let postImprSum = 0;
    let postViewsSum = 0;
    let postClicksSum = 0;

    for (const pc of chPosts) {
      if (!pc.platformPostId) continue;
      let pm: PostMetricSnapshot | null = null;
      try {
        if (ch.platform === "facebook") {
          pm = await fetchFacebookPostMetrics(pc.platformPostId, accessToken);
        } else if (ch.platform === "instagram") {
          const direct = meta.oauthProvider === "instagram_direct" || accessToken.startsWith("IG");
          pm = await fetchInstagramPostMetrics(
            pc.platformPostId,
            direct ? IG_GRAPH : META_GRAPH,
            accessToken
          );
        } else if (ch.platform === "threads") {
          pm = await fetchThreadsPostMetrics(pc.platformPostId, accessToken);
        } else if (ch.platform === "youtube") {
          pm = await fetchYouTubePostMetrics(pc.platformPostId, accessToken);
        }
      } catch (err) {
        warnings.push(
          `${ch.displayName} post ${pc.platformPostId}: ${
            err instanceof Error ? err.message : "sync error"
          }`
        );
      }

      if (pm) {
        const existingMetric = await prisma.postMetric.findFirst({
          where: { postChannelId: pc.id },
          orderBy: { collectedAt: "desc" },
        });
        if (existingMetric) {
          await prisma.postMetric.update({
            where: { id: existingMetric.id },
            data: { ...pm, collectedAt: new Date() },
          });
        } else {
          await prisma.postMetric.create({
            data: { postChannelId: pc.id, ...pm },
          });
        }
        postEngSum += pm.likes + pm.comments + pm.shares;
        postReachSum += pm.reach;
        postImprSum += pm.impressions;
        postViewsSum += pm.views;
        postClicksSum += pm.clicks;
        syncedPosts++;
      }
    }

    let snapshot: ChannelMetricSnapshot | null = null;
    try {
      if (ch.platform === "facebook") {
        snapshot = await fetchFacebookChannelMetrics(
          meta.pageId || ch.platformUserId,
          accessToken
        );
      } else if (ch.platform === "instagram") {
        const direct = meta.oauthProvider === "instagram_direct" || accessToken.startsWith("IG");
        snapshot = await fetchInstagramChannelMetrics(
          direct ? "me" : meta.igBusinessAccountId || ch.platformUserId,
          direct ? IG_GRAPH : META_GRAPH,
          accessToken
        );
      } else if (ch.platform === "threads") {
        snapshot = await fetchThreadsChannelMetrics(ch.platformUserId, accessToken);
      } else if (ch.platform === "youtube") {
        snapshot = await fetchYouTubeChannelMetrics(accessToken);
      } else if (ch.platform === "tiktok") {
        snapshot = await fetchTikTokChannelMetrics(accessToken);
      }
    } catch (err) {
      warnings.push(
        `${ch.displayName}: ${err instanceof Error ? err.message : "gagal mengambil metrics"}`
      );
    }

    if (snapshot) {
      // Combine channel insights with real aggregated post metrics if page-level insights weren't granted
      const finalSnapshot: ChannelMetricSnapshot = {
        followers: snapshot.followers,
        reach: Math.max(snapshot.reach, postReachSum),
        impressions: Math.max(snapshot.impressions, postImprSum),
        engagement: Math.max(snapshot.engagement, postEngSum),
        clicks: Math.max(snapshot.clicks, postClicksSum),
        views: Math.max(snapshot.views, postViewsSum),
      };

      const existingToday = await prisma.channelMetric.findFirst({
        where: {
          channelId: ch.id,
          collectedAt: { gte: startOfToday },
        },
        orderBy: { collectedAt: "desc" },
      });

      if (existingToday) {
        await prisma.channelMetric.update({
          where: { id: existingToday.id },
          data: { ...finalSnapshot, collectedAt: new Date() },
        });
      } else {
        await prisma.channelMetric.create({
          data: { channelId: ch.id, ...finalSnapshot },
        });
      }

      if (finalSnapshot.followers !== meta.followersCount) {
        await prisma.channel.update({
          where: { id: ch.id },
          data: {
            metadata: { ...meta, followersCount: finalSnapshot.followers } as object,
          },
        });
      }

      syncedChannels++;
    }
  }

  return { syncedChannels, syncedPosts, warnings };
}

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * Computes real best posting windows strictly from published posts with non-zero metrics.
 * Returns an empty array when there isn't enough real engagement history yet.
 */
export function computeBestTimesFromPosts(
  posts: PostWithRelations[],
  postMetrics: PostMetricRecord[]
): Array<{ day: string; window: string; uplift: string }> {
  const metricByPc = new Map(postMetrics.map((m) => [m.postChannelId, m]));
  const buckets = new Map<string, { day: string; startHour: number; totalScore: number; count: number }>();

  let overallScore = 0;
  let overallCount = 0;

  for (const post of posts) {
    if (!post.publishedAt) continue;
    const score = post.postChannels.reduce((acc, pc) => {
      const pm = metricByPc.get(pc.id);
      if (!pm) return acc;
      return acc + pm.likes * 3 + pm.comments * 5 + pm.shares * 6 + pm.reach + pm.views;
    }, 0);
    if (score <= 0) continue;

    const dt = new Date(post.publishedAt);
    if (Number.isNaN(dt.getTime())) continue;

    const dayName = WEEKDAY_NAMES[dt.getUTCDay()];
    const startHour = Math.floor(dt.getUTCHours() / 2) * 2;
    const key = `${dayName}-${startHour}`;
    const existing = buckets.get(key) || { day: dayName, startHour, totalScore: 0, count: 0 };
    existing.totalScore += score;
    existing.count += 1;
    buckets.set(key, existing);

    overallScore += score;
    overallCount += 1;
  }

  if (overallCount < 2 || buckets.size === 0) {
    return [];
  }

  const globalAvg = overallScore / overallCount;

  return Array.from(buckets.values())
    .map((b) => {
      const avg = b.totalScore / b.count;
      const diffPct = globalAvg > 0 ? Math.round(((avg - globalAvg) / globalAvg) * 100) : 0;
      const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;
      const endHour = (b.startHour + 2) % 24;
      return {
        day: b.day,
        window: `${pad(b.startHour)} – ${pad(endHour)} UTC`,
        uplift: diffPct >= 0 ? `+${diffPct}% vs avg` : `${diffPct}% vs avg`,
        avg,
      };
    })
    .sort((a, b) => b.avg - a.avg)
    .slice(0, 3)
    .map(({ day, window, uplift }) => ({ day, window, uplift }));
}
