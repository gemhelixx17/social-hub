import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { getPlatformAdapter } from "@/lib/platforms";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { sanitizeChannelForClient } from "@/lib/channels/sanitize";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const channel = await store.getChannel(auth.session.workspace.id, id);
  if (!channel) {
    return NextResponse.json({ error: "Channel not found" }, { status: 404 });
  }

  const adapter = getPlatformAdapter(channel.platform);
  if (!adapter.config.supportsTokenRefresh) {
    return NextResponse.json(
      { error: "This platform does not support automatic token refresh" },
      { status: 400 }
    );
  }

  try {
    const refreshPlain = channel.refreshTokenEncrypted
      ? decryptSecret(channel.refreshTokenEncrypted)
      : decryptSecret(channel.accessTokenEncrypted);

    const refreshed = await adapter.refreshToken(refreshPlain);
    const expiresAt = refreshed.expiresInSeconds
      ? new Date(Date.now() + refreshed.expiresInSeconds * 1000).toISOString()
      : null;

    const updated = await store.updateChannel(auth.session.workspace.id, id, {
      accessTokenEncrypted: encryptSecret(refreshed.accessToken),
      refreshTokenEncrypted: refreshed.refreshToken
        ? encryptSecret(refreshed.refreshToken)
        : channel.refreshTokenEncrypted,
      tokenExpiresAt: expiresAt,
      status: "connected",
    });

    return NextResponse.json({
      channel: updated ? sanitizeChannelForClient(updated) : null,
    });
  } catch (err) {
    await store.updateChannel(auth.session.workspace.id, id, {
      status: "needs_reconnect",
    });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Token refresh failed" },
      { status: 502 }
    );
  }
}
