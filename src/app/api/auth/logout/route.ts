import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies } from "@/lib/auth/session";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

export async function POST(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true });
  clearAuthCookies(response);
  return response;
}
