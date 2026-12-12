import { NextRequest } from "next/server";
import { assertChannelAllowed, authenticateV1Request } from "@/lib/api/v1-auth";
import { sanitizeChannelForClient } from "@/lib/channels/sanitize";
import { store } from "@/lib/db/store";
import { getPlatformAdapter } from "@/lib/platforms";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "channels:manage");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const forbidden = await assertChannelAllowed(auth.ctx, id);
  if (forbidden) return forbidden;

  const channel = await store.getChannel(auth.ctx.workspaceId, id);
  if (!channel) {
    return auth.ctx.respondError("CHANNEL_NOT_FOUND", `Channel "${id}" not found.`, 404);
  }

  const adapter = getPlatformAdapter(channel.platform);
  if (!adapter.config.supportsTokenRefresh) {
    return auth.ctx.respondError(
      "UNSUPPORTED",
      "This platform does not support automatic token refresh.",
      400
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

    const updated = await store.updateChannel(auth.ctx.workspaceId, id, {
      accessTokenEncrypted: encryptSecret(refreshed.accessToken),
      refreshTokenEncrypted: refreshed.refreshToken
        ? encryptSecret(refreshed.refreshToken)
        : channel.refreshTokenEncrypted,
      tokenExpiresAt: expiresAt,
      status: "connected",
    });

    await dispatchWorkspaceWebhook({
      workspaceId: auth.ctx.workspaceId,
      event: "channel.token_refreshed",
      data: {
        channel_id: id,
        platform: channel.platform,
        username: channel.username,
        status: "connected",
        token_expires_at: expiresAt,
      },
    });

    return auth.ctx.respondSuccess({
      channel: updated ? sanitizeChannelForClient(updated) : null,
    });
  } catch (err) {
    await store.updateChannel(auth.ctx.workspaceId, id, {
      status: "needs_reconnect",
    });
    return auth.ctx.respondError(
      "REFRESH_FAILED",
      err instanceof Error ? err.message : "Token refresh failed",
      502
    );
  }
}
