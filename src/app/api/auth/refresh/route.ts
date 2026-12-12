import { NextRequest, NextResponse } from "next/server";
import {
  clearAuthCookies,
  issueSessionTokens,
  sanitizeUser,
  setAuthCookies,
} from "@/lib/auth/session";
import { REFRESH_COOKIE_NAME, verifyRefreshToken } from "@/lib/security/jwt";
import { store } from "@/lib/db/store";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (!refreshToken) {
    return NextResponse.json({ error: "Missing refresh token" }, { status: 401 });
  }

  const payload = await verifyRefreshToken(refreshToken);
  if (!payload) {
    const res = NextResponse.json({ error: "Invalid refresh token" }, { status: 401 });
    clearAuthCookies(res);
    return res;
  }

  const user = await store.findUserById(payload.sub);
  const workspace = await store.getWorkspaceById(payload.workspaceId);
  if (!user || !workspace) {
    const res = NextResponse.json({ error: "Session user not found" }, { status: 401 });
    clearAuthCookies(res);
    return res;
  }

  const tokens = await issueSessionTokens(user, workspace);
  const response = NextResponse.json({
    user: sanitizeUser(user),
    workspace,
  });
  setAuthCookies(response, tokens);
  return response;
}
