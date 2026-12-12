import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";
import { sanitizeChannelForClient } from "@/lib/channels/sanitize";

const updateChannelSchema = z.object({
  status: z.enum(["connected", "expired", "needs_reconnect"]).optional(),
  scheduleSlots: z
    .object({
      days: z.array(z.number().int().min(0).max(6)),
      times: z.array(z.string().regex(/^\d{2}:\d{2}$/)),
    })
    .optional(),
  accountType: z.enum(["business", "creator", "personal", "page", "channel"]).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await store.getChannel(auth.session.workspace.id, id);
  if (!existing) {
    return NextResponse.json({ error: "Channel not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = updateChannelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload" },
      { status: 400 }
    );
  }

  const updated = await store.updateChannel(auth.session.workspace.id, id, {
    status: parsed.data.status,
    metadata: {
      ...existing.metadata,
      ...(parsed.data.scheduleSlots ? { scheduleSlots: parsed.data.scheduleSlots } : {}),
      ...(parsed.data.accountType ? { accountType: parsed.data.accountType } : {}),
    },
  });

  return NextResponse.json({
    channel: updated ? sanitizeChannelForClient(updated) : null,
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const removed = await store.deleteChannel(auth.session.workspace.id, id);
  if (!removed) {
    return NextResponse.json({ error: "Channel not found" }, { status: 404 });
  }

  await dispatchWorkspaceWebhook({
    workspaceId: auth.session.workspace.id,
    event: "channel.disconnected",
    data: {
      channel_id: removed.id,
      platform: removed.platform,
      username: removed.username,
      status: "disconnected",
    },
  });

  return NextResponse.json({ ok: true });
}
