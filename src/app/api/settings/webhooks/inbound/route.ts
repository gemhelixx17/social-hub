import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import {
  contentTypeSchema,
  platformOptionsSchema,
} from "@/lib/validation/platform-options";

const createInboundSchema = z.object({
  name: z.string().min(2).max(80),
  defaultChannelIds: z.array(z.string().min(1)).default([]),
  defaultMode: z.enum(["publish_now", "queue", "draft"]).default("queue"),
  defaultContentType: contentTypeSchema.optional().default("post"),
  presetPlatformOptions: platformOptionsSchema.optional().default({}),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const inboundWebhooks = await store.listInboundWebhooks(auth.session.workspace.id);
  return NextResponse.json({ inboundWebhooks });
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

  const parsed = createInboundSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid inbound webhook" },
      { status: 400 }
    );
  }

  const token = `wh_in_${crypto.randomBytes(14).toString("hex")}`;
  const created = await store.createInboundWebhook({
    workspaceId: auth.session.workspace.id,
    name: parsed.data.name,
    token,
    defaultChannelIds: parsed.data.defaultChannelIds,
    defaultMode: parsed.data.defaultMode,
    defaultContentType: parsed.data.defaultContentType,
    presetPlatformOptions: parsed.data.presetPlatformOptions || {},
    isActive: true,
  });

  return NextResponse.json({ inboundWebhook: created }, { status: 201 });
}
