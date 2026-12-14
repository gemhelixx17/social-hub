import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/utils";

function getGoogleClientId(): string | undefined {
  return process.env.GOOGLE_AUTH_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim();
}

export async function GET(request: NextRequest) {
  const clientId = getGoogleClientId();
  const baseUrl = getAppBaseUrl();

  if (!clientId) {
    return NextResponse.redirect(
      `${baseUrl}/login?error=${encodeURIComponent(
        "Login dengan Google belum dikonfigurasi (GOOGLE_CLIENT_ID belum diisi di .env)."
      )}`
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const redirectParam = request.nextUrl.searchParams.get("redirect") || "/dashboard";
  const safeRedirect =
    redirectParam.startsWith("/") && !redirectParam.startsWith("//")
      ? redirectParam
      : "/dashboard";

  const redirectUri = `${baseUrl}/api/auth/google/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state,
  });

  const response = NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
  const isProd = process.env.NODE_ENV === "production";
  response.cookies.set("vsb_google_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: 600,
    path: "/",
  });
  response.cookies.set("vsb_google_oauth_redirect", safeRedirect, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: 600,
    path: "/",
  });
  return response;
}
