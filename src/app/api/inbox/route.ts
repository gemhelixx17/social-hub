import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import type { Platform } from "@/lib/db/types";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

export interface UnifiedInboxItem {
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

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const typeFilter = request.nextUrl.searchParams.get("type") || "all";
  const platformFilter = request.nextUrl.searchParams.get("platform") || "all";
  const channelFilter = request.nextUrl.searchParams.get("channelId") || undefined;

  const [channels, comments, messages] = await Promise.all([
    store.listChannels(auth.session.workspace.id),
    store.listComments(auth.session.workspace.id, channelFilter),
    store.listMessages(auth.session.workspace.id, channelFilter),
  ]);

  const channelMap = new Map(channels.map((c) => [c.id, c]));

  const items: UnifiedInboxItem[] = [];

  if (typeFilter === "all" || typeFilter === "comment") {
    for (const c of comments) {
      const ch = channelMap.get(c.channelId);
      if (!ch) continue;
      if (platformFilter !== "all" && ch.platform !== platformFilter) continue;
      items.push({
        id: c.id,
        kind: "comment",
        channelId: ch.id,
        platform: ch.platform,
        channelName: ch.displayName,
        channelUsername: ch.username,
        author: c.author,
        text: c.text,
        direction: c.author === `@${ch.username}` ? "outbound" : "inbound",
        platformPostId: c.platformPostId,
        parentId: c.parentId ?? null,
        isRead: true,
        createdAt: c.createdAt,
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
        channelId: ch.id,
        platform: ch.platform,
        channelName: ch.displayName,
        channelUsername: ch.username,
        author: m.sender,
        text: m.text,
        direction: m.direction,
        platformPostId: null,
        parentId: null,
        isRead: m.isRead,
        createdAt: m.createdAt,
      });
    }
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return NextResponse.json({
    items,
    unreadCount: items.filter((i) => !i.isRead).length,
    channels: channels.map((c) => ({
      id: c.id,
      platform: c.platform,
      displayName: c.displayName,
      username: c.username,
    })),
  });
}

const markReadSchema = z.object({
  messageId: z.string().min(1),
});

export async function PATCH(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "messageId required" }, { status: 400 });
  }

  await store.markMessageRead(auth.session.workspace.id, parsed.data.messageId);
  return NextResponse.json({ ok: true });
}
