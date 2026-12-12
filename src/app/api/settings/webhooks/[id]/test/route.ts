import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { ALL_WEBHOOK_EVENTS, type WebhookEventType } from "@/lib/db/types";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { sendTestWebhookPing } from "@/lib/webhooks/dispatcher";

const testSchema = z.object({
  event: z.enum(ALL_WEBHOOK_EVENTS as [string, ...string[]]).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  let event: WebhookEventType = "post.published";
  try {
    const raw = await request.text();
    if (raw) {
      const parsed = testSchema.safeParse(JSON.parse(raw));
      if (parsed.success && parsed.data.event) {
        event = parsed.data.event as WebhookEventType;
      }
    }
  } catch {
    // Allow empty body default
  }

  const { id } = await context.params;
  const result = await sendTestWebhookPing(auth.session.workspace.id, id, event);
  if (!result) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: result.ok, statusCode: result.statusCode, durationMs: result.durationMs });
}
