import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME, verifyAccessToken, verifyRefreshToken } from "@/lib/security/jwt";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/create",
  "/calendar",
  "/queue",
  "/channels",
  "/settings",
  "/inbox",
  "/analytics",
  "/media",
  "/oauth/mock",
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const access = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  if (access) {
    const payload = await verifyAccessToken(access);
    if (payload) return NextResponse.next();
  }

  const refresh = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (refresh) {
    const payload = await verifyRefreshToken(refresh);
    if (payload) return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("redirect", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/create/:path*",
    "/calendar/:path*",
    "/queue/:path*",
    "/channels/:path*",
    "/settings/:path*",
    "/inbox/:path*",
    "/analytics/:path*",
    "/media/:path*",
    "/oauth/mock/:path*",
  ],
};
