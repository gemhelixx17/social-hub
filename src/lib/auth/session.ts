import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from "@/lib/security/jwt";
import { store } from "@/lib/db/store";
import type { UserRecord, WorkspaceRecord } from "@/lib/db/types";

export interface AuthSession {
  user: Omit<UserRecord, "passwordHash">;
  workspace: WorkspaceRecord;
}

export function sanitizeUser(user: UserRecord): Omit<UserRecord, "passwordHash"> {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

export function setAuthCookies(
  response: NextResponse,
  tokens: { accessToken: string; refreshToken: string }
): void {
  const isProd = process.env.NODE_ENV === "production";
  response.cookies.set(ACCESS_COOKIE_NAME, tokens.accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 2, // 2 hours
  });
  response.cookies.set(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.delete(ACCESS_COOKIE_NAME);
  response.cookies.delete(REFRESH_COOKIE_NAME);
}

export async function issueSessionTokens(user: UserRecord, workspace: WorkspaceRecord) {
  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken({ sub: user.id, email: user.email, workspaceId: workspace.id }),
    signRefreshToken({ sub: user.id, workspaceId: workspace.id }),
  ]);
  return { accessToken, refreshToken };
}

export async function getSessionFromCookies(): Promise<AuthSession | null> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  if (accessToken) {
    const payload = await verifyAccessToken(accessToken);
    if (payload) {
      const user = await store.findUserById(payload.sub);
      const workspace = await store.getWorkspaceById(payload.workspaceId);
      if (user && workspace) {
        return { user: sanitizeUser(user), workspace };
      }
    }
  }

  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;
  if (refreshToken) {
    const payload = await verifyRefreshToken(refreshToken);
    if (payload) {
      const user = await store.findUserById(payload.sub);
      const workspace = await store.getWorkspaceById(payload.workspaceId);
      if (user && workspace) {
        return { user: sanitizeUser(user), workspace };
      }
    }
  }
  return null;
}

export async function requireApiAuth(
  request: NextRequest
): Promise<{ session: AuthSession } | { errorResponse: NextResponse }> {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  if (token) {
    const payload = await verifyAccessToken(token);
    if (payload) {
      const user = await store.findUserById(payload.sub);
      const workspace = await store.getWorkspaceById(payload.workspaceId);
      if (user && workspace) {
        return { session: { user: sanitizeUser(user), workspace } };
      }
    }
  }

  const refresh = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (refresh) {
    const payload = await verifyRefreshToken(refresh);
    if (payload) {
      const user = await store.findUserById(payload.sub);
      const workspace = await store.getWorkspaceById(payload.workspaceId);
      if (user && workspace) {
        return { session: { user: sanitizeUser(user), workspace } };
      }
    }
  }

  return {
    errorResponse: NextResponse.json(
      { error: "Unauthorized. Please sign in." },
      { status: 401 }
    ),
  };
}
