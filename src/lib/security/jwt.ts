import { SignJWT, jwtVerify } from "jose";

export const ACCESS_COOKIE_NAME = "vsb_access_token";
export const REFRESH_COOKIE_NAME = "vsb_refresh_token";

export interface AccessTokenPayload {
  sub: string;
  email: string;
  workspaceId: string;
  type: "access";
}

export interface RefreshTokenPayload {
  sub: string;
  workspaceId: string;
  type: "refresh";
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || "dev-vibe-sosmed-jwt-secret-key-2026";
  return new TextEncoder().encode(secret);
}

function getRefreshSecret(): Uint8Array {
  const secret = process.env.JWT_REFRESH_SECRET || "dev-vibe-sosmed-refresh-secret-key-2026";
  return new TextEncoder().encode(secret);
}

export async function signAccessToken(payload: Omit<AccessTokenPayload, "type">): Promise<string> {
  return new SignJWT({ ...payload, type: "access" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(getJwtSecret());
}

export async function signRefreshToken(payload: Omit<RefreshTokenPayload, "type">): Promise<string> {
  return new SignJWT({ ...payload, type: "refresh" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getRefreshSecret());
}

export async function verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (payload.type !== "access" || typeof payload.sub !== "string" || typeof payload.workspaceId !== "string") {
      return null;
    }
    return {
      sub: payload.sub,
      email: String(payload.email || ""),
      workspaceId: payload.workspaceId,
      type: "access",
    };
  } catch {
    return null;
  }
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getRefreshSecret());
    if (payload.type !== "refresh" || typeof payload.sub !== "string" || typeof payload.workspaceId !== "string") {
      return null;
    }
    return {
      sub: payload.sub,
      workspaceId: payload.workspaceId,
      type: "refresh",
    };
  } catch {
    return null;
  }
}
