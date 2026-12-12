import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { getPlatformAdapter, hydrateDecryptedChannel } from "@/lib/platforms";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const replySchema = z.object({
  kind: z.enum(["comment", "dm"]),
  channelId: z.string().min(1),
  platformPostId: z.string().nullable().optional(),
  parentId: z.string().nullable().optional(),
  recipient: z.string().optional(),
  text: z.string().min(1, "Reply text cannot be empty").max(2200),
});

export async function POST(request: NextRequest) {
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

  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid reply" },
      { status: 400 }
    );
  }

  const channel = await store.getChannel(auth.session.workspace.id, parsed.data.channelId);
  if (!channel) {
    return NextResponse.json({ error: "Channel not found" }, { status: 404 });
  }

  if (parsed.data.kind === "comment") {
    const adapter = getPlatformAdapter(channel.platform);
    const decrypted = hydrateDecryptedChannel(channel);
    const targetPostId = parsed.data.platformPostId || "mock_post";
    const result = await adapter.comment(decrypted, targetPostId, parsed.data.text);

    const saved = await store.createComment({
      workspaceId: auth.session.workspace.id,
      channelId: channel.id,
      platformPostId: targetPostId,
      platformCommentId: result.platformCommentId,
      parentId: parsed.data.parentId ?? null,
      author: `@${channel.username}`,
      text: parsed.data.text,
    });
    return NextResponse.json({ item: saved }, { status: 201 });
  }

  const savedMsg = await store.createMessage({
    workspaceId: auth.session.workspace.id,
    channelId: channel.id,
    platformMessageId: `dm_out_${Date.now()}`,
    sender: parsed.data.recipient ? `To ${parsed.data.recipient}` : `@${channel.username}`,
    text: parsed.data.text,
    direction: "outbound",
    isRead: true,
  });

  return NextResponse.json({ item: savedMsg }, { status: 201 });
}
