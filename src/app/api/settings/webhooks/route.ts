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

const createWebhookSchema = z.object({
  url: z.string().url("Valid HTTPS or HTTP webhook URL is required"),
  description: z.string().max(120).nullable().optional(),
  events: z
    .array(z.enum(ALL_WEBHOOK_EVENTS as [string, ...string[]]))
    .min(1, "Select at least 1 webhook event"),
  platformsFilter: z
    .array(z.enum(SUPPORTED_PLATFORMS as [Platform, ...Platform[]]))
    .optional()
    .default([]),
  contentTypesFilter: z.array(contentTypeSchema).optional().default([]),
  channelIdsFilter: z.array(z.string()).optional().default([]),
  customHeaders: z.record(z.string(), z.string()).optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const webhooks = await store.listWebhooks(auth.session.workspace.id);
  return NextResponse.json({ webhooks });
}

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

  const parsed = createWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid webhook configuration" },
      { status: 400 }
    );
  }

  const created = await store.createWebhook({
    workspaceId: auth.session.workspace.id,
    url: parsed.data.url,
    description: parsed.data.description?.trim() || null,
    events: parsed.data.events as typeof ALL_WEBHOOK_EVENTS,
    platformsFilter: parsed.data.platformsFilter,
    contentTypesFilter: parsed.data.contentTypesFilter,
    channelIdsFilter: parsed.data.channelIdsFilter,
    customHeaders: parsed.data.customHeaders || {},
    secret: generateWebhookSecret(),
    isActive: true,
  });

  return NextResponse.json({ webhook: created }, { status: 201 });
}
