import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { sanitizeChannelForClient } from "@/lib/channels/sanitize";
import { store } from "@/lib/db/store";
import { ALL_API_SCOPES, ALL_PLATFORM_ACTION_SCOPES } from "@/lib/db/types";
import { generateApiKeyToken } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const createApiKeySchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(80),
  scopes: z
    .array(z.enum(ALL_API_SCOPES as [string, ...string[]]))
    .min(1, "Select at least 1 scope"),
  platformScopes: z
    .array(z.enum(ALL_PLATFORM_ACTION_SCOPES as [string, ...string[]]))
    .optional()
    .default(["*"]),
  allowedChannelIds: z.array(z.string()).optional().default([]),
  expiresAt: z.string().nullable().optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const [keys, logs, channels] = await Promise.all([
    store.listApiKeys(auth.session.workspace.id),
    store.listApiKeyUsageLogs(auth.session.workspace.id, 30),
    store.listChannels(auth.session.workspace.id),
  ]);

  return NextResponse.json({
    apiKeys: keys.map(({ keyHash: _h, ...safe }) => safe),
    usageLogs: logs,
    channels: channels.map(sanitizeChannelForClient),
  });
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

  const parsed = createApiKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const { rawKey, keyPrefix, keyHash } = generateApiKeyToken();
  const created = await store.createApiKey({
    workspaceId: auth.session.workspace.id,
    name: parsed.data.name,
    keyPrefix,
    keyHash,
    scopes: parsed.data.scopes as typeof ALL_API_SCOPES,
    platformScopes: (parsed.data.platformScopes.length > 0
      ? parsed.data.platformScopes
      : ["*"]) as typeof ALL_PLATFORM_ACTION_SCOPES,
    allowedChannelIds: parsed.data.allowedChannelIds,
    expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt).toISOString() : null,
    isActive: true,
  });

  const { keyHash: _h, ...safeKey } = created;
  return NextResponse.json({ apiKey: safeKey, secretKey: rawKey }, { status: 201 });
}
