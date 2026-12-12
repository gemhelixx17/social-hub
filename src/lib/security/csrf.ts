import { NextRequest } from "next/server";

/**
 * Verifies same-origin for cookie-authenticated mutating requests (POST, PATCH, PUT, DELETE).
 * Public API v1 endpoints use explicit Bearer / X-API-Key headers and bypass cookie CSRF checks.
 */
export function verifyCsrfOrigin(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!origin) {
    // Allow non-browser / same-site curl requests when Referer matches or when no Origin sent
    const referer = request.headers.get("referer");
    if (!referer || !host) return true;
    try {
      const refUrl = new URL(referer);
      return refUrl.host === host;
    } catch {
      return false;
    }
  }

  if (!host) return true;
  try {
    const originUrl = new URL(origin);
    return originUrl.host === host;
  } catch {
    return false;
  }
}
