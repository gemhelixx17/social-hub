import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import {
  ALL_WEBHOOK_EVENTS,
  SUPPORTED_PLATFORMS,
  type Platform,
} from "@/lib/db/types";
import { generateWebhookSecret } from "@/lib/security/crypto";
import { contentTypeSchema } from "@/lib/validation/platform-options";

const createV1WebhookSchema = z.object({
  url: z.string().url("Valid HTTPS or HTTP webhook URL is required"),
  description: z.string().max(120).nullable().optional(),
  events: z
    .array(z.enum(ALL_WEBHOOK_EVENTS as [string, ...string[]]))
    .min(1, "Select at least 1 event"),
  platforms_filter: z
    .array(z.enum(SUPPORTED_PLATFORMS as [Platform, ...Platform[]]))
    .optional()
    .default([]),
  content_types_filter: z.array(contentTypeSchema).optional().default([]),
  channel_ids_filter: z.array(z.string()).optional().default([]),
  custom_headers: z.record(z.string(), z.string()).optional().default({}),
});

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "webhooks:manage");
  if ("response" in auth) return auth.response;

  const webhooks = await store.listWebhooks(auth.ctx.workspaceId);
  return auth.ctx.respondSuccess({
    webhooks: webhooks.map(({ secret: _s, ...safe }) => safe),
  });
}

export async function POST(request: NextRequest) {
  const auth = await authenticateV1Request(request, "webhooks:manage");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return auth.ctx.respondError("INVALID_JSON", "Request body must be valid JSON.", 400);
  }

  const parsed = createV1WebhookSchema.safeParse(body);
  if (!parsed.success) {
    return auth.ctx.respondError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid webhook configuration.",
      400
    );
  }

  const created = await store.createWebhook({
    workspaceId: auth.ctx.workspaceId,
    url: parsed.data.url,
    description: parsed.data.description?.trim() || null,
    events: parsed.data.events as typeof ALL_WEBHOOK_EVENTS,
    platformsFilter: parsed.data.platforms_filter,
    contentTypesFilter: parsed.data.content_types_filter,
    channelIdsFilter: parsed.data.channel_ids_filter,
    customHeaders: parsed.data.custom_headers,
    secret: generateWebhookSecret(),
    isActive: true,
  });

  return auth.ctx.respondSuccess({ webhook: created }, 201);
}
