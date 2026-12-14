import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { SUPPORTED_PLATFORMS, type Platform } from "@/lib/db/types";
import { getPlatformAdapter } from "@/lib/platforms";
import { encryptSecret } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { getAppBaseUrl, isMockMode } from "@/lib/utils";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const mockConnectSchema = z.object({
  username: z.string().min(2).max(64),
  displayName: z.string().min(2).max(80),
  accountType: z.enum(["business", "creator", "personal", "page", "channel"]).optional(),
  linkedFacebookPageId: z.string().optional(),
  linkedFacebookPageName: z.string().optional(),
});

async function saveConnectedProfiles(
  workspaceId: string,
  platform: Platform,
  profiles: Awaited<ReturnType<ReturnType<typeof getPlatformAdapter>["connect"]>>
) {
  const saved = [];
  for (const p of profiles) {
    const expiresAt = p.expiresInSeconds
      ? new Date(Date.now() + p.expiresInSeconds * 1000).toISOString()
      : null;
    const channel = await store.upsertChannel({
      workspaceId,
      platform,
      platformUserId: p.platformUserId,
      username: p.username,
      displayName: p.displayName,
      profilePictureUrl: p.profilePictureUrl,
      accessTokenEncrypted: encryptSecret(p.accessToken),
      refreshTokenEncrypted: p.refreshToken ? encryptSecret(p.refreshToken) : null,
      tokenExpiresAt: expiresAt,
      status: "connected",
      metadata: p.metadata,
    });
    await dispatchWorkspaceWebhook({
      workspaceId,
      event: "channel.connected",
      data: {
        channel_id: channel.id,
        platform: channel.platform,
        username: channel.username,
        status: "connected",
      },
    });
    saved.push(channel);
  }
  return saved;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ platform: string }> }
) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) {
    return NextResponse.redirect(`${getAppBaseUrl()}/login`);
  }

  const { platform } = await context.params;
  if (!SUPPORTED_PLATFORMS.includes(platform as Platform)) {
    return NextResponse.redirect(`${getAppBaseUrl()}/channels?error=unsupported_platform`);
  }

  const code = request.nextUrl.searchParams.get("code");
  const error = request.nextUrl.searchParams.get("error");
  const errorDesc =
    request.nextUrl.searchParams.get("error_description") ||
    request.nextUrl.searchParams.get("error_reason");
  if (error || !code) {
    const fullErr = errorDesc
      ? `${error || "oauth_error"}: ${errorDesc}`
      : error || "oauth_cancelled";
    return NextResponse.redirect(
      `${getAppBaseUrl()}/channels?error=${encodeURIComponent(fullErr)}`
    );
  }

  const mode = request.cookies.get(`vsb_oauth_mode_${platform}`)?.value || undefined;
  const cleanCode = code.replace(/#_$/, "");

  try {
    const adapter = getPlatformAdapter(platform as Platform);
    const redirectUri = `${getAppBaseUrl()}/api/oauth/${platform}/callback`;
    const profiles = await adapter.connect({ code: cleanCode, redirectUri, mode });
    await saveConnectedProfiles(auth.session.workspace.id, platform as Platform, profiles);
    const response = NextResponse.redirect(`${getAppBaseUrl()}/channels?connected=${platform}`);
    response.cookies.delete(`vsb_oauth_mode_${platform}`);
    return response;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "OAuth connection failed";
    const response = NextResponse.redirect(
      `${getAppBaseUrl()}/channels?error=${encodeURIComponent(msg)}`
    );
    response.cookies.delete(`vsb_oauth_mode_${platform}`);
    return response;
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ platform: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  if (!isMockMode()) {
    return NextResponse.json(
      { error: "Mock OAuth endpoint is disabled when MOCK_MODE=false" },
      { status: 403 }
    );
  }

  const { platform } = await context.params;
  if (!SUPPORTED_PLATFORMS.includes(platform as Platform)) {
    return NextResponse.json({ error: "Unsupported platform" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = mockConnectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid channel details" },
      { status: 400 }
    );
  }

  try {
    const adapter = getPlatformAdapter(platform as Platform);
    const redirectUri = `${getAppBaseUrl()}/api/oauth/${platform}/callback`;
    const profiles = await adapter.connect({
      redirectUri,
      mockInput: parsed.data,
    });
    const saved = await saveConnectedProfiles(
      auth.session.workspace.id,
      platform as Platform,
      profiles
    );
    return NextResponse.json({ channels: saved }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to connect channel";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
