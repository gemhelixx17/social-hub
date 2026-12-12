import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import type { WebhookEventType } from "@/lib/db/types";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { deliverWebhookPayload } from "@/lib/webhooks/dispatcher";

const replaySchema = z.object({
  deliveryId: z.string().min(1),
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

  const { id } = await context.params;
  const webhook = await store.getWebhook(auth.session.workspace.id, id);
  if (!webhook) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = replaySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "deliveryId is required" }, { status: 400 });
  }

  const delivery = await store.getWebhookDelivery(
    auth.session.workspace.id,
    id,
    parsed.data.deliveryId
  );
  if (!delivery) {
    return NextResponse.json({ error: "Delivery log not found" }, { status: 404 });
  }

  const result = await deliverWebhookPayload({
    webhookId: webhook.id,
    url: webhook.url,
    secret: webhook.secret,
    customHeaders: webhook.customHeaders,
    event: delivery.event as WebhookEventType,
    payload: delivery.payload,
    maxRetries: 1,
  });

  return NextResponse.json(result);
}
