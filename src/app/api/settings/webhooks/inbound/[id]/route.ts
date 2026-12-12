import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import {
  contentTypeSchema,
  platformOptionsSchema,
} from "@/lib/validation/platform-options";

const patchInboundSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  defaultChannelIds: z.array(z.string()).optional(),
  defaultMode: z.enum(["publish_now", "queue", "draft"]).optional(),
  defaultContentType: contentTypeSchema.optional(),
  presetPlatformOptions: platformOptionsSchema,
  isActive: z.boolean().optional(),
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = patchInboundSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  }

  const updated = await store.updateInboundWebhook(auth.session.workspace.id, id, parsed.data);
  if (!updated) {
    return NextResponse.json({ error: "Inbound trigger not found" }, { status: 404 });
  }
  return NextResponse.json({ inboundWebhook: updated });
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
  const ok = await store.deleteInboundWebhook(auth.session.workspace.id, id);
  if (!ok) {
    return NextResponse.json({ error: "Inbound trigger not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
