import crypto from "crypto";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { issueSessionTokens, setAuthCookies } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { getAppBaseUrl } from "@/lib/utils";

function getGoogleCredentials() {
  return {
    clientId:
      process.env.GOOGLE_AUTH_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim() || "",
    clientSecret:
      process.env.GOOGLE_AUTH_CLIENT_SECRET?.trim() ||
      process.env.GOOGLE_CLIENT_SECRET?.trim() ||
      "",
  };
}

function redirectWithError(baseUrl: string, message: string): NextResponse {
  const res = NextResponse.redirect(
    `${baseUrl}/login?error=${encodeURIComponent(message)}`
  );
  res.cookies.delete("vsb_google_oauth_state");
  res.cookies.delete("vsb_google_oauth_redirect");
  return res;
}

export async function GET(request: NextRequest) {
  const baseUrl = getAppBaseUrl();
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const error = request.nextUrl.searchParams.get("error");

  if (error) {
    return redirectWithError(baseUrl, `Google login dibatalkan: ${error}`);
  }
  if (!code || !state) {
    return redirectWithError(baseUrl, "Parameter OAuth Google tidak lengkap.");
  }

  const savedState = request.cookies.get("vsb_google_oauth_state")?.value;
  if (!savedState || savedState !== state) {
    return redirectWithError(baseUrl, "Sesi OAuth Google tidak valid atau kedaluwarsa. Coba lagi.");
  }

  const { clientId, clientSecret } = getGoogleCredentials();
  if (!clientId || !clientSecret) {
    return redirectWithError(
      baseUrl,
      "GOOGLE_CLIENT_ID atau GOOGLE_CLIENT_SECRET belum dikonfigurasi di .env."
    );
  }

  try {
    const redirectUri = `${baseUrl}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      return redirectWithError(
        baseUrl,
        tokenJson.error_description || tokenJson.error || "Gagal menukar token Google OAuth."
      );
    }

    const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!userInfoRes.ok || !profile.sub || !profile.email) {
      return redirectWithError(baseUrl, "Gagal mengambil profil akun Google.");
    }
    if (profile.email_verified === false) {
      return redirectWithError(baseUrl, "Email akun Google belum terverifikasi.");
    }

    let user = await store.findUserByGoogleId(profile.sub);
    let workspace = user ? await store.getWorkspaceForUser(user.id) : null;

    if (!user) {
      const byEmail = await store.findUserByEmail(profile.email);
      if (byEmail) {
        user =
          (await store.linkGoogleAccount(byEmail.id, profile.sub, profile.picture || null)) ||
          byEmail;
        workspace = await store.getWorkspaceForUser(user.id);
      } else {
        const randomPasswordHash = await bcrypt.hash(
          crypto.randomBytes(32).toString("hex"),
          10
        );
        const created = await store.createUserWithWorkspace({
          email: profile.email,
          passwordHash: randomPasswordHash,
          name: profile.name?.trim() || profile.email.split("@")[0],
          timezone: "Asia/Jakarta",
          googleId: profile.sub,
          avatarUrl: profile.picture || null,
        });
        user = created.user;
        workspace = created.workspace;
      }
    }

    if (!user || !workspace) {
      return redirectWithError(baseUrl, "Workspace gagal disiapkan untuk akun Google ini.");
    }

    const tokens = await issueSessionTokens(user, workspace);
    const savedRedirect = request.cookies.get("vsb_google_oauth_redirect")?.value || "/dashboard";
    const safeRedirect =
      savedRedirect.startsWith("/") && !savedRedirect.startsWith("//")
        ? savedRedirect
        : "/dashboard";

    const response = NextResponse.redirect(`${baseUrl}${safeRedirect}`);
    setAuthCookies(response, tokens);
    response.cookies.delete("vsb_google_oauth_state");
    response.cookies.delete("vsb_google_oauth_redirect");
    return response;
  } catch (err) {
    console.error("[Auth:Google] Callback error:", err);
    return redirectWithError(
      baseUrl,
      err instanceof Error ? err.message : "Terjadi kesalahan saat login dengan Google."
    );
  }
}
