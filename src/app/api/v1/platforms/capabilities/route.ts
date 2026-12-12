import { NextRequest } from "next/server";
import { authenticateV1Request } from "@/lib/api/v1-auth";
import {
  ALL_API_SCOPES,
  ALL_PLATFORM_ACTION_SCOPES,
  ALL_WEBHOOK_EVENTS,
} from "@/lib/db/types";
import { PLATFORM_CAPABILITIES } from "@/lib/platforms/constraints";

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "channels:read");
  if ("response" in auth) return auth.response;

  return auth.ctx.respondSuccess({
    platforms: PLATFORM_CAPABILITIES,
    resource_scopes: ALL_API_SCOPES,
    platform_action_scopes: ALL_PLATFORM_ACTION_SCOPES,
    webhook_events: ALL_WEBHOOK_EVENTS,
    key_restrictions: {
      platform_scopes: auth.ctx.apiKey.platformScopes?.length
        ? auth.ctx.apiKey.platformScopes
        : ["*"],
      allowed_channel_ids: auth.ctx.apiKey.allowedChannelIds || [],
    },
  });
}
