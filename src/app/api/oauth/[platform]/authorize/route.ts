import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { requireApiAuth } from "@/lib/auth/session";
import { SUPPORTED_PLATFORMS, type Platform } from "@/lib/db/types";
import { getPlatformAdapter } from "@/lib/platforms";
import { getAppBaseUrl } from "@/lib/utils";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ platform: string }> }
) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { platform } = await context.params;
  if (!SUPPORTED_PLATFORMS.includes(platform as Platform)) {
    return NextResponse.json({ error: "Unsupported platform" }, { status: 400 });
  }

  const adapter = getPlatformAdapter(platform as Platform);
  const state = crypto.randomBytes(16).toString("hex");
  const redirectUri = `${getAppBaseUrl()}/api/oauth/${platform}/callback`;
  const authUrl = adapter.getAuthUrl({ state, redirectUri });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(`vsb_oauth_state_${platform}`, state, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return response;
}
