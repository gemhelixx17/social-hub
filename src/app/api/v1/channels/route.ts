import { NextRequest } from "next/server";
import { authenticateV1Request } from "@/lib/api/v1-auth";
import { sanitizeChannelForClient } from "@/lib/channels/sanitize";
import { store } from "@/lib/db/store";

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "channels:read");
  if ("response" in auth) return auth.response;

  const allowedIds = auth.ctx.apiKey.allowedChannelIds || [];
  const allChannels = await store.listChannels(auth.ctx.workspaceId);
  const filtered =
    allowedIds.length > 0
      ? allChannels.filter((ch) => allowedIds.includes(ch.id))
      : allChannels;

  return auth.ctx.respondSuccess({
    channels: filtered.map(sanitizeChannelForClient),
  });
}
