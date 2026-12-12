import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import type {
  ApiKeyRecord,
  ApiKeyScope,
  ContentType,
  Platform,
  PlatformActionScope,
} from "@/lib/db/types";
import { normalizeScopeContentType } from "@/lib/platforms/constraints";
import { sha256 } from "@/lib/security/crypto";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export function apiSuccess<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ success: true, data, error: null }, { status });
}

export function apiError(
  code: string,
  message: string,
  status = 400
): NextResponse {
  return NextResponse.json(
    { success: false, data: null, error: { code, message } },
    { status }
  );
}

function extractApiKeyFromRequest(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  const xApiKey = request.headers.get("x-api-key");
  if (xApiKey) {
    return xApiKey.trim();
  }
  return null;
}

export interface V1AuthContext {
  apiKey: ApiKeyRecord;
  workspaceId: string;
  ip: string;
  endpoint: string;
  method: string;
  respondSuccess: <T>(data: T, status?: number) => Promise<NextResponse>;
  respondError: (code: string, message: string, status?: number) => Promise<NextResponse>;
}

export async function authenticateV1Request(
  request: NextRequest,
  requiredScope: ApiKeyScope
): Promise<{ ctx: V1AuthContext } | { response: NextResponse }> {
  const rawKey = extractApiKeyFromRequest(request);
  const ip = getClientIp(request);
  const endpoint = request.nextUrl.pathname;
  const method = request.method;

  if (!rawKey || !rawKey.startsWith("sk_live_")) {
    return {
      response: apiError(
        "UNAUTHORIZED",
        "Missing or invalid API key. Pass Authorization: Bearer sk_live_... or X-API-Key header.",
        401
      ),
    };
  }

  const keyHash = sha256(rawKey);
  const apiKey = await store.findApiKeyByHash(keyHash);
  if (!apiKey) {
    return {
      response: apiError("UNAUTHORIZED", "Invalid API key.", 401),
    };
  }

  if (!apiKey.isActive) {
    await store.recordApiKeyUsage({
      apiKeyId: apiKey.id,
      endpoint,
      method,
      statusCode: 401,
      ip,
    });
    return {
      response: apiError("KEY_REVOKED", "This API key has been revoked.", 401),
    };
  }

  if (apiKey.expiresAt && new Date(apiKey.expiresAt).getTime() <= Date.now()) {
    await store.recordApiKeyUsage({
      apiKeyId: apiKey.id,
      endpoint,
      method,
      statusCode: 401,
      ip,
    });
    return {
      response: apiError("KEY_EXPIRED", "This API key has expired.", 401),
    };
  }

  // Enforce 100 requests / minute per API key
  const rl = checkRateLimit(`v1:${apiKey.id}`, 100, 60_000);
  if (!rl.allowed) {
    await store.recordApiKeyUsage({
      apiKeyId: apiKey.id,
      endpoint,
      method,
      statusCode: 429,
      ip,
    });
    const res = apiError(
      "RATE_LIMIT_EXCEEDED",
      `Rate limit of 100 requests/minute exceeded. Retry after ${rl.resetAfterSeconds}s.`,
      429
    );
    res.headers.set("Retry-After", String(rl.resetAfterSeconds));
    return { response: res };
  }

  if (!apiKey.scopes.includes(requiredScope)) {
    await store.recordApiKeyUsage({
      apiKeyId: apiKey.id,
      endpoint,
      method,
      statusCode: 403,
      ip,
    });
    return {
      response: apiError(
        "FORBIDDEN_SCOPE",
        `API key lacks required scope: ${requiredScope}`,
        403
      ),
    };
  }

  return {
    ctx: {
      apiKey,
      workspaceId: apiKey.workspaceId,
      ip,
      endpoint,
      method,
      respondSuccess: async <T,>(data: T, status = 200) => {
        await store.recordApiKeyUsage({
          apiKeyId: apiKey.id,
          endpoint,
          method,
          statusCode: status,
          ip,
        });
        const res = apiSuccess(data, status);
        res.headers.set("X-RateLimit-Limit", String(rl.limit));
        res.headers.set("X-RateLimit-Remaining", String(rl.remaining));
        return res;
      },
      respondError: async (code: string, message: string, status = 400) => {
        await store.recordApiKeyUsage({
          apiKeyId: apiKey.id,
          endpoint,
          method,
          statusCode: status,
          ip,
        });
        return apiError(code, message, status);
      },
    },
  };
}

export async function assertChannelAllowed(
  ctx: V1AuthContext,
  channelId: string
): Promise<NextResponse | null> {
  const allowedIds = ctx.apiKey.allowedChannelIds || [];
  if (allowedIds.length === 0 || allowedIds.includes(channelId)) {
    return null;
  }
  return ctx.respondError(
    "FORBIDDEN_CHANNEL",
    `This API key is not authorized for channel "${channelId}".`,
    403
  );
}

export async function assertPlatformActionAllowed(
  ctx: V1AuthContext,
  platform: Platform,
  contentType: ContentType
): Promise<NextResponse | null> {
  const scopes = ctx.apiKey.platformScopes || ["*"];
  if (
    scopes.length === 0 ||
    scopes.includes("*") ||
    scopes.includes(`${platform}:*` as PlatformActionScope)
  ) {
    return null;
  }

  const normalized = normalizeScopeContentType(platform, contentType);
  const direct = `${platform}:${contentType}` as PlatformActionScope;
  const canonical = `${platform}:${normalized}` as PlatformActionScope;

  if (scopes.includes(canonical) || scopes.includes(direct)) {
    return null;
  }

  return ctx.respondError(
    "FORBIDDEN_PLATFORM_ACTION",
    `API key platform scope does not allow "${platform}:${normalized}".`,
    403
  );
}
