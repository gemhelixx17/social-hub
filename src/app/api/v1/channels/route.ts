import { NextRequest } from "next/server";
import { authenticateV1Request } from "@/lib/api/v1-auth";
import { sanitizeChannelForClient } from "@/lib/channels/sanitize";
import { store } from "@/lib/db/store";

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "channels:read");
  if ("response" in auth) return auth.response;

  const channels = await store.listChannels(auth.ctx.workspaceId);
  return auth.ctx.respondSuccess({
    channels: channels.map(sanitizeChannelForClient),
  });
}
