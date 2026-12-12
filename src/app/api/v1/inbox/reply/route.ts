import { NextRequest } from "next/server";
import { z } from "zod";
import { assertChannelAllowed, authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import { getPlatformAdapter, hydrateDecryptedChannel } from "@/lib/platforms";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const v1ReplySchema = z.object({
  kind: z.enum(["comment", "dm"]).default("comment"),
  channel_id: z.string().min(1),
  platform_post_id: z.string().nullable().optional(),
  parent_id: z.string().nullable().optional(),
  recipient: z.string().optional(),
  text: z.string().min(1, "text cannot be empty").max(2200),
});

export async function POST(request: NextRequest) {
  const auth = await authenticateV1Request(request, "inbox:reply");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return auth.ctx.respondError("INVALID_JSON", "Request body must be valid JSON.", 400);
  }

  const parsed = v1ReplySchema.safeParse(body);
  if (!parsed.success) {
    return auth.ctx.respondError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid reply payload.",
      400
    );
  }

  const forbidden = await assertChannelAllowed(auth.ctx, parsed.data.channel_id);
  if (forbidden) return forbidden;

  const channel = await store.getChannel(auth.ctx.workspaceId, parsed.data.channel_id);
  if (!channel) {
    return auth.ctx.respondError(
      "CHANNEL_NOT_FOUND",
      `Channel "${parsed.data.channel_id}" not found.`,
      404
    );
  }

  if (parsed.data.kind === "comment") {
    try {
      const adapter = getPlatformAdapter(channel.platform);
      const decrypted = hydrateDecryptedChannel(channel);
      const targetPostId = parsed.data.platform_post_id || "mock_post";
      const result = await adapter.comment(decrypted, targetPostId, parsed.data.text);

      const saved = await store.createComment({
        workspaceId: auth.ctx.workspaceId,
        channelId: channel.id,
        platformPostId: targetPostId,
        platformCommentId: result.platformCommentId,
        parentId: parsed.data.parent_id ?? null,
        author: `@${channel.username}`,
        text: parsed.data.text,
      });

      await dispatchWorkspaceWebhook({
        workspaceId: auth.ctx.workspaceId,
        event: "comment.replied",
        data: {
          channel_id: channel.id,
          platform: channel.platform,
          post_id: targetPostId,
          comment_id: saved.id,
          parent_id: saved.parentId,
          text: saved.text,
        },
      });

      return auth.ctx.respondSuccess({ item: saved }, 201);
    } catch (err) {
      return auth.ctx.respondError(
        "PLATFORM_COMMENT_ERROR",
        err instanceof Error ? err.message : "Failed to send comment reply.",
        502
      );
    }
  }

  const savedMsg = await store.createMessage({
    workspaceId: auth.ctx.workspaceId,
    channelId: channel.id,
    platformMessageId: `dm_out_${Date.now()}`,
    sender: parsed.data.recipient ? `To ${parsed.data.recipient}` : `@${channel.username}`,
    text: parsed.data.text,
    direction: "outbound",
    isRead: true,
  });

  return auth.ctx.respondSuccess({ item: savedMsg }, 201);
}
