import { store } from "@/lib/db/store";
import type { ContentType, Platform, WebhookEventType } from "@/lib/db/types";
import { signWebhookPayload } from "@/lib/security/crypto";

export interface WebhookDispatchInput {
  workspaceId: string;
  event: WebhookEventType;
  data: Record<string, unknown>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function deliverWebhookPayload(params: {
  webhookId: string;
  url: string;
  secret: string;
  customHeaders?: Record<string, string>;
  event: WebhookEventType;
  payload: Record<string, unknown>;
  maxRetries?: number;
}): Promise<{ ok: boolean; statusCode: number | null; durationMs: number }> {
  const rawBody = JSON.stringify(params.payload);
  const signature = signWebhookPayload(params.secret, rawBody);
  const maxRetries = params.maxRetries ?? 3;

  let lastStatus: number | null = null;
  let lastDuration = 0;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    let statusCode: number | null = null;
    let responseText: string | null = null;
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(params.url, {
        method: "POST",
        headers: {
          ...(params.customHeaders || {}),
          "Content-Type": "application/json",
          "X-Signature": signature,
          "X-Webhook-Event": params.event,
        },
        body: rawBody,
        signal: controller.signal,
      });
      clearTimeout(timer);
      lastDuration = Date.now() - started;
      statusCode = res.status;
      lastStatus = statusCode;
      responseText = (await res.text()).slice(0, 1200);

      await store.addWebhookDelivery({
        webhookId: params.webhookId,
        event: params.event,
        payload: params.payload,
        statusCode,
        response: responseText,
        durationMs: lastDuration,
        retryCount: attempt,
      });

      if (res.ok) {
        return { ok: true, statusCode, durationMs: lastDuration };
      }
    } catch (err) {
      lastDuration = Date.now() - started;
      responseText = err instanceof Error ? err.message : "Delivery request failed";
      await store.addWebhookDelivery({
        webhookId: params.webhookId,
        event: params.event,
        payload: params.payload,
        statusCode,
        response: responseText,
        durationMs: lastDuration,
        retryCount: attempt,
      });
    }

    if (attempt < maxRetries - 1) {
      const backoffMs = Math.min(4000, 400 * Math.pow(2, attempt));
      await sleep(backoffMs);
    }
  }

  return { ok: false, statusCode: lastStatus, durationMs: lastDuration };
}

export async function dispatchWorkspaceWebhook(input: WebhookDispatchInput): Promise<void> {
  try {
    const webhooks = await store.listWebhooks(input.workspaceId);
    const evPlatform =
      typeof input.data.platform === "string" ? (input.data.platform as Platform) : null;
    const evContentType =
      typeof input.data.content_type === "string"
        ? (input.data.content_type as ContentType)
        : null;
    const evChannelId =
      typeof input.data.channel_id === "string" ? input.data.channel_id : null;

    const matching = webhooks.filter((w) => {
      if (!w.isActive || !w.events.includes(input.event)) return false;

      const pFilter = w.platformsFilter || [];
      if (pFilter.length > 0) {
        if (!evPlatform || !pFilter.includes(evPlatform)) return false;
      }

      const ctFilter = w.contentTypesFilter || [];
      if (ctFilter.length > 0) {
        if (!evContentType || !ctFilter.includes(evContentType)) return false;
      }

      const chFilter = w.channelIdsFilter || [];
      if (chFilter.length > 0) {
        if (!evChannelId || !chFilter.includes(evChannelId)) return false;
      }

      return true;
    });
    if (matching.length === 0) return;

    const payload: Record<string, unknown> = {
      event: input.event,
      timestamp: new Date().toISOString(),
      workspace_id: input.workspaceId,
      data: input.data,
    };

    void Promise.allSettled(
      matching.map((w) =>
        deliverWebhookPayload({
          webhookId: w.id,
          url: w.url,
          secret: w.secret,
          customHeaders: w.customHeaders,
          event: input.event,
          payload,
          maxRetries: 3,
        })
      )
    );
  } catch (err) {
    console.error("[WebhookDispatcher] Error scheduling delivery:", err);
  }
}

export async function sendTestWebhookPing(
  workspaceId: string,
  webhookId: string,
  event: WebhookEventType = "post.published"
): Promise<{ ok: boolean; statusCode: number | null; durationMs: number } | null> {
  const webhook = await store.getWebhook(workspaceId, webhookId);
  if (!webhook) return null;
  const payload = {
    event,
    timestamp: new Date().toISOString(),
    workspace_id: workspaceId,
    data: {
      post_id: "post_test_ping",
      channel_id: "ch_test_ping",
      platform: "instagram",
      status: event.split(".")[1] || "ok",
      url: "https://instagram.com/p/test_ping",
      test: true,
    },
  };
  return deliverWebhookPayload({
    webhookId: webhook.id,
    url: webhook.url,
    secret: webhook.secret,
    customHeaders: webhook.customHeaders,
    event,
    payload,
    maxRetries: 1,
  });
}
