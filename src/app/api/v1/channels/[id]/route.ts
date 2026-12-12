import { NextRequest } from "next/server";
import { z } from "zod";
import { assertChannelAllowed, authenticateV1Request } from "@/lib/api/v1-auth";
import { sanitizeChannelForClient } from "@/lib/channels/sanitize";
import { store } from "@/lib/db/store";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const patchChannelSchema = z.object({
  status: z.enum(["connected", "expired", "needs_reconnect"]).optional(),
  schedule_slots: z
    .object({
      days: z.array(z.number().int().min(0).max(6)),
      times: z.array(z.string().regex(/^\d{2}:\d{2}$/)),
    })
    .optional(),
  account_type: z
    .enum(["business", "creator", "personal", "page", "channel"])
    .optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "channels:manage");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const forbidden = await assertChannelAllowed(auth.ctx, id);
  if (forbidden) return forbidden;

  const existing = await store.getChannel(auth.ctx.workspaceId, id);
  if (!existing) {
    return auth.ctx.respondError("CHANNEL_NOT_FOUND", `Channel "${id}" not found.`, 404);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return auth.ctx.respondError("INVALID_JSON", "Request body must be valid JSON.", 400);
  }

  const parsed = patchChannelSchema.safeParse(body);
  if (!parsed.success) {
    return auth.ctx.respondError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid channel update payload.",
      400
    );
  }

  const updated = await store.updateChannel(auth.ctx.workspaceId, id, {
    status: parsed.data.status,
    metadata: {
      ...existing.metadata,
      ...(parsed.data.schedule_slots ? { scheduleSlots: parsed.data.schedule_slots } : {}),
      ...(parsed.data.account_type ? { accountType: parsed.data.account_type } : {}),
    },
  });

  return auth.ctx.respondSuccess({
    channel: updated ? sanitizeChannelForClient(updated) : null,
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "channels:manage");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const forbidden = await assertChannelAllowed(auth.ctx, id);
  if (forbidden) return forbidden;

  const removed = await store.deleteChannel(auth.ctx.workspaceId, id);
  if (!removed) {
    return auth.ctx.respondError("CHANNEL_NOT_FOUND", `Channel "${id}" not found.`, 404);
  }

  await dispatchWorkspaceWebhook({
    workspaceId: auth.ctx.workspaceId,
    event: "channel.disconnected",
    data: {
      channel_id: removed.id,
      platform: removed.platform,
      username: removed.username,
      status: "disconnected",
    },
  });

  return auth.ctx.respondSuccess({ deleted: true, id });
}
