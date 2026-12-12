import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { sendTestWebhookPing } from "@/lib/webhooks/dispatcher";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const ok = await sendTestWebhookPing(auth.session.workspace.id, id);
  if (!ok) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
