import { NextRequest, NextResponse } from "next/server";

/**
 * Built-in local webhook receiver for testing HMAC-SHA256 outbound deliveries
 * without needing an external tunnel in local development.
 */
export async function POST(request: NextRequest) {
  const signature = request.headers.get("x-signature");
  const event = request.headers.get("x-webhook-event");
  const rawBody = await request.text();

  return NextResponse.json({
    ok: true,
    receivedAt: new Date().toISOString(),
    event: event || "unknown",
    signaturePresent: Boolean(signature),
    signaturePrefix: signature ? signature.slice(0, 18) : null,
    payloadBytes: rawBody.length,
  });
}
