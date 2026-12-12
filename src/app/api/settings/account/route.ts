import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies, requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

export async function DELETE(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  await store.deleteUserAndWorkspace(auth.session.user.id, auth.session.workspace.id);
  const res = NextResponse.json({ ok: true });
  clearAuthCookies(res);
  return res;
}
