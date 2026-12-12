import { NextRequest } from "next/server";
import { assertChannelAllowed, authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import type { Platform } from "@/lib/db/types";

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "inbox:read");
  if ("response" in auth) return auth.response;

  const typeFilter = request.nextUrl.searchParams.get("type") || "all";
  const platformFilter = request.nextUrl.searchParams.get("platform") || "all";
  const channelFilter =
    request.nextUrl.searchParams.get("channel_id") ||
    request.nextUrl.searchParams.get("channelId") ||
    undefined;

  if (channelFilter) {
    const forbidden = await assertChannelAllowed(auth.ctx, channelFilter);
    if (forbidden) return forbidden;
  }

  const allowedIds = auth.ctx.apiKey.allowedChannelIds || [];
  const [channels, comments, messages] = await Promise.all([
    store.listChannels(auth.ctx.workspaceId),
    store.listComments(auth.ctx.workspaceId, channelFilter),
    store.listMessages(auth.ctx.workspaceId, channelFilter),
  ]);

  const channelMap = new Map(
    channels
      .filter((c) => allowedIds.length === 0 || allowedIds.includes(c.id))
      .map((c) => [c.id, c])
  );

  const items: Array<{
    id: string;
    kind: "comment" | "dm";
    channel_id: string;
    platform: Platform;
    channel_username: string;
    author: string;
    text: string;
    direction: "inbound" | "outbound";
    platform_post_id: string | null;
    parent_id: string | null;
    is_read: boolean;
    created_at: string;
  }> = [];

  if (typeFilter === "all" || typeFilter === "comment") {
    for (const c of comments) {
      const ch = channelMap.get(c.channelId);
      if (!ch) continue;
      if (platformFilter !== "all" && ch.platform !== platformFilter) continue;
      items.push({
        id: c.id,
        kind: "comment",
        channel_id: ch.id,
        platform: ch.platform,
        channel_username: ch.username,
        author: c.author,
        text: c.text,
        direction: c.author === `@${ch.username}` ? "outbound" : "inbound",
        platform_post_id: c.platformPostId,
        parent_id: c.parentId ?? null,
        is_read: true,
        created_at: c.createdAt,
      });
    }
  }

  if (typeFilter === "all" || typeFilter === "dm") {
    for (const m of messages) {
      const ch = channelMap.get(m.channelId);
      if (!ch) continue;
      if (platformFilter !== "all" && ch.platform !== platformFilter) continue;
      items.push({
        id: m.id,
        kind: "dm",
        channel_id: ch.id,
        platform: ch.platform,
        channel_username: ch.username,
        author: m.sender,
        text: m.text,
        direction: m.direction,
        platform_post_id: null,
        parent_id: null,
        is_read: m.isRead,
        created_at: m.createdAt,
      });
    }
  }

  items.sort((a, b) => b.created_at.localeCompare(a.created_at));

  return auth.ctx.respondSuccess({
    items,
    unread_count: items.filter((i) => !i.is_read).length,
  });
}
