import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import {
  ALL_WEBHOOK_EVENTS,
  SUPPORTED_PLATFORMS,
  type Platform,
} from "@/lib/db/types";
import { generateWebhookSecret } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { contentTypeSchema } from "@/lib/validation/platform-options";

const updateWebhookSchema = z.object({
  url: z.string().url().optional(),
  description: z.string().max(120).nullable().optional(),
  events: z.array(z.enum(ALL_WEBHOOK_EVENTS as [string, ...string[]])).optional(),
  platformsFilter: z
    .array(z.enum(SUPPORTED_PLATFORMS as [Platform, ...Platform[]]))
    .optional(),
  contentTypesFilter: z.array(contentTypeSchema).optional(),
  channelIdsFilter: z.array(z.string()).optional(),
  customHeaders: z.record(z.string(), z.string()).optional(),
  isActive: z.boolean().optional(),
  rotateSecret: z.boolean().optional(),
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

  const parsed = updateWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  const updated = await store.updateWebhook(auth.session.workspace.id, id, {
    url: parsed.data.url,
    description: parsed.data.description,
    events: parsed.data.events as typeof ALL_WEBHOOK_EVENTS | undefined,
    platformsFilter: parsed.data.platformsFilter,
    contentTypesFilter: parsed.data.contentTypesFilter,
    channelIdsFilter: parsed.data.channelIdsFilter,
    customHeaders: parsed.data.customHeaders,
    isActive: parsed.data.isActive,
    secret: parsed.data.rotateSecret ? generateWebhookSecret() : undefined,
  });
  if (!updated) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }
  return NextResponse.json({ webhook: updated });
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
  const deleted = await store.deleteWebhook(auth.session.workspace.id, id);
  if (!deleted) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
