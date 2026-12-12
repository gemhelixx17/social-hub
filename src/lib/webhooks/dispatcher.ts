import { store } from "@/lib/db/store";
import type { WebhookEventType } from "@/lib/db/types";
import { signWebhookPayload } from "@/lib/security/crypto";

export interface WebhookDispatchInput {
  workspaceId: string;
  event: WebhookEventType;
  data: Record<string, unknown>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function deliverWithRetries(
  webhookId: string,
  url: string,
  secret: string,
  event: WebhookEventType,
  payload: Record<string, unknown>
): Promise<void> {
  const rawBody = JSON.stringify(payload);
  const signature = signWebhookPayload(secret, rawBody);
  const maxRetries = 3;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    let statusCode: number | null = null;
    let responseText: string | null = null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Signature": signature,
          "X-Webhook-Event": event,
        },
        body: rawBody,
        signal: controller.signal,
      });
      clearTimeout(timer);
      statusCode = res.status;
      responseText = (await res.text()).slice(0, 1000);

      await store.addWebhookDelivery({
        webhookId,
        event,
        payload,
        statusCode,
        response: responseText,
        retryCount: attempt,
      });

      if (res.ok) {
        return;
      }
    } catch (err) {
      responseText = err instanceof Error ? err.message : "Delivery request failed";
      await store.addWebhookDelivery({
        webhookId,
        event,
        payload,
        statusCode,
        response: responseText,
        retryCount: attempt,
      });
    }

    if (attempt < maxRetries - 1) {
      const backoffMs = Math.min(4000, 400 * Math.pow(2, attempt));
      await sleep(backoffMs);
    }
  }
}

export async function dispatchWorkspaceWebhook(input: WebhookDispatchInput): Promise<void> {
  try {
    const webhooks = await store.listWebhooks(input.workspaceId);
    const matching = webhooks.filter(
      (w) => w.isActive && w.events.includes(input.event)
    );
    if (matching.length === 0) return;

    const payload: Record<string, unknown> = {
      event: input.event,
      timestamp: new Date().toISOString(),
      workspace_id: input.workspaceId,
      data: input.data,
    };

    // Fire asynchronously without blocking caller
    void Promise.allSettled(
      matching.map((w) => deliverWithRetries(w.id, w.url, w.secret, input.event, payload))
    );
  } catch (err) {
    console.error("[WebhookDispatcher] Error scheduling delivery:", err);
  }
}

export async function sendTestWebhookPing(
  workspaceId: string,
  webhookId: string
): Promise<boolean> {
  const webhook = await store.getWebhook(workspaceId, webhookId);
  if (!webhook) return false;
  const payload = {
    event: "post.published",
    timestamp: new Date().toISOString(),
    workspace_id: workspaceId,
    data: {
      post_id: "post_test_ping",
      channel_id: "ch_test_ping",
      platform: "instagram",
      status: "published",
      url: "https://instagram.com/p/test_ping",
      test: true,
    },
  };
  await deliverWithRetries(webhook.id, webhook.url, webhook.secret, "post.published", payload);
  return true;
}
