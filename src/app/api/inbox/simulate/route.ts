import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const simulateSchema = z.object({
  kind: z.enum(["comment", "dm"]),
  channelId: z.string().min(1),
  author: z.string().min(1).max(60),
  text: z.string().min(1).max(500),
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

  const parsed = simulateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid simulation input" },
      { status: 400 }
    );
  }

  const channel = await store.getChannel(auth.session.workspace.id, parsed.data.channelId);
  if (!channel) {
    return NextResponse.json({ error: "Channel not found" }, { status: 404 });
  }

  if (parsed.data.kind === "comment") {
    const comment = await store.createComment({
      workspaceId: auth.session.workspace.id,
      channelId: channel.id,
      platformPostId: `${channel.platform}_post_demo`,
      platformCommentId: `cmt_in_${Date.now()}`,
      parentId: null,
      author: parsed.data.author,
      text: parsed.data.text,
    });

    await dispatchWorkspaceWebhook({
      workspaceId: auth.session.workspace.id,
      event: "comment.received",
      data: {
        channel_id: channel.id,
        platform: channel.platform,
        comment_id: comment.id,
        author: comment.author,
        text: comment.text,
      },
    });

    return NextResponse.json({ item: comment }, { status: 201 });
  }

  const msg = await store.createMessage({
    workspaceId: auth.session.workspace.id,
    channelId: channel.id,
    platformMessageId: `dm_in_${Date.now()}`,
    sender: parsed.data.author,
    text: parsed.data.text,
    direction: "inbound",
    isRead: false,
  });

  await dispatchWorkspaceWebhook({
    workspaceId: auth.session.workspace.id,
    event: "message.received",
    data: {
      channel_id: channel.id,
      platform: channel.platform,
      message_id: msg.id,
      sender: msg.sender,
      text: msg.text,
    },
  });

  return NextResponse.json({ item: msg }, { status: 201 });
}
