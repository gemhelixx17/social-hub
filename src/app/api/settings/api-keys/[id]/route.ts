import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { ALL_API_SCOPES, ALL_PLATFORM_ACTION_SCOPES } from "@/lib/db/types";
import { generateApiKeyToken } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const actionSchema = z.object({
  action: z.enum(["revoke", "regenerate", "update"]),
  name: z.string().min(2).max(80).optional(),
  scopes: z.array(z.enum(ALL_API_SCOPES as [string, ...string[]])).min(1).optional(),
  platformScopes: z.array(z.enum(ALL_PLATFORM_ACTION_SCOPES as [string, ...string[]])).optional(),
  allowedChannelIds: z.array(z.string()).optional(),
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

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  if (parsed.data.action === "revoke") {
    const updated = await store.updateApiKey(auth.session.workspace.id, id, {
      isActive: false,
    });
    if (!updated) {
      return NextResponse.json({ error: "API Key not found" }, { status: 404 });
    }
    const { keyHash: _h, ...safe } = updated;
    return NextResponse.json({ apiKey: safe });
  }

  if (parsed.data.action === "update") {
    const updated = await store.updateApiKey(auth.session.workspace.id, id, {
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.scopes
        ? { scopes: parsed.data.scopes as typeof ALL_API_SCOPES }
        : {}),
      ...(parsed.data.platformScopes
        ? {
            platformScopes: (parsed.data.platformScopes.length > 0
              ? parsed.data.platformScopes
              : ["*"]) as typeof ALL_PLATFORM_ACTION_SCOPES,
          }
        : {}),
      ...(parsed.data.allowedChannelIds !== undefined
        ? { allowedChannelIds: parsed.data.allowedChannelIds }
        : {}),
    });
    if (!updated) {
      return NextResponse.json({ error: "API Key not found" }, { status: 404 });
    }
    const { keyHash: _h, ...safe } = updated;
    return NextResponse.json({ apiKey: safe });
  }

  // Regenerate key hash + prefix while keeping name/scopes
  const { rawKey, keyPrefix, keyHash } = generateApiKeyToken();
  const updated = await store.updateApiKey(auth.session.workspace.id, id, {
    keyPrefix,
    keyHash,
    isActive: true,
  });
  if (!updated) {
    return NextResponse.json({ error: "API Key not found" }, { status: 404 });
  }
  const { keyHash: _h, ...safe } = updated;
  return NextResponse.json({ apiKey: safe, secretKey: rawKey });
}
