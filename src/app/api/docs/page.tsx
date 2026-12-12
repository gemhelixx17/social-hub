import Link from "next/link";
import { ArrowLeft, BookOpen, Shield, Webhook, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const ENDPOINTS = [
  {
    method: "GET",
    path: "/api/v1/channels",
    scope: "channels:read",
    description: "List all connected channels in your workspace.",
    curl: `curl -X GET "http://localhost:3000/api/v1/channels" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    method: "POST",
    path: "/api/v1/posts",
    scope: "posts:create",
    description:
      "Create and immediately publish, schedule (ISO8601), or queue a multi-channel post with optional per-channel captions and first comment.",
    curl: `curl -X POST "http://localhost:3000/api/v1/posts" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "channels": ["ch_ig_demo_001", "ch_fb_demo_001"],
    "caption": "Automated launch post via VibeBridge API",
    "media_urls": ["https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=1080"],
    "scheduled_at": null,
    "publish_now": true,
    "first_comment": "Docs link in bio!",
    "per_channel": {
      "ch_fb_demo_001": { "caption": "Facebook-specific launch announcement!" }
    }
  }'`,
  },
  {
    method: "GET",
    path: "/api/v1/posts",
    scope: "posts:read",
    description: "List posts with optional filters: ?status=published|scheduled|queued|failed|draft, ?channel=<id>, ?date=YYYY-MM-DD.",
    curl: `curl -X GET "http://localhost:3000/api/v1/posts?status=scheduled" \\
  -H "X-API-Key: sk_live_YOUR_KEY"`,
  },
  {
    method: "GET",
    path: "/api/v1/posts/:id",
    scope: "posts:read",
    description: "Retrieve a single post, per-channel platform URLs, and publish attempt logs.",
    curl: `curl -X GET "http://localhost:3000/api/v1/posts/post_demo_published_1" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    method: "DELETE",
    path: "/api/v1/posts/:id",
    scope: "posts:delete",
    description: "Cancel a scheduled/queued post or delete a draft.",
    curl: `curl -X DELETE "http://localhost:3000/api/v1/posts/POST_ID" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    method: "POST",
    path: "/api/v1/posts/:id/publish-now",
    scope: "posts:create",
    description: "Force a scheduled, queued, or draft post to publish immediately via the background worker.",
    curl: `curl -X POST "http://localhost:3000/api/v1/posts/POST_ID/publish-now" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    method: "POST",
    path: "/api/v1/comments",
    scope: "comments:create",
    description: "Create a comment or reply on a published platform post.",
    curl: `curl -X POST "http://localhost:3000/api/v1/comments" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "channel_id": "ch_ig_demo_001",
    "post_id": "ig_media_18092341",
    "text": "Thanks for watching!"
  }'`,
  },
  {
    method: "GET",
    path: "/api/v1/comments",
    scope: "comments:read",
    description: "List comments by ?channel_id=... (and optional &post_id=...).",
    curl: `curl -X GET "http://localhost:3000/api/v1/comments?channel_id=ch_ig_demo_001" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
];

export default function ApiDocsPage() {
  return (
    <div className="min-h-screen bg-background px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-6">
          <div className="space-y-1">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Dashboard
            </Link>
            <div className="flex items-center gap-2.5 pt-1">
              <BookOpen className="h-6 w-6 text-primary" />
              <h1 className="text-2xl font-bold tracking-tight">VibeBridge Public API v1</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Publish, schedule, and comment programmatically from n8n, Zapier, Make, or custom backends.
            </p>
          </div>
          <Link
            href="/settings/api-keys"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
          >
            Manage API Keys
          </Link>
        </div>

        {/* Auth & Response Format */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border bg-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Shield className="h-4 w-4 text-primary" />
              Authentication &amp; Rate Limits
            </div>
            <p className="text-xs text-muted-foreground">
              Pass your scoped key (<code className="font-mono">sk_live_...</code>) using either:
            </p>
            <pre className="overflow-x-auto rounded-lg bg-secondary p-3 font-mono text-[11px]">
{`Authorization: Bearer sk_live_...
# or
X-API-Key: sk_live_...`}
            </pre>
            <p className="text-xs text-muted-foreground">
              Rate limit: <strong>100 requests / minute</strong> per API key. Exceeding returns HTTP{" "}
              <code className="font-mono">429</code>.
            </p>
          </div>

          <div className="rounded-xl border bg-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Zap className="h-4 w-4 text-primary" />
              Consistent JSON Envelope
            </div>
            <pre className="overflow-x-auto rounded-lg bg-secondary p-3 font-mono text-[11px]">
{`{
  "success": true,
  "data": { ... },
  "error": null
}

// On error (400 / 401 / 403 / 404 / 429):
{
  "success": false,
  "data": null,
  "error": { "code": "FORBIDDEN_SCOPE", "message": "..." }
}`}
            </pre>
          </div>
        </div>

        {/* Endpoints */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold">Endpoints</h2>
          {ENDPOINTS.map((ep) => (
            <div key={`${ep.method}-${ep.path}`} className="rounded-xl border bg-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 font-mono text-sm">
                  <Badge
                    variant={
                      ep.method === "GET"
                        ? "secondary"
                        : ep.method === "DELETE"
                        ? "destructive"
                        : "default"
                    }
                  >
                    {ep.method}
                  </Badge>
                  <span className="font-semibold">{ep.path}</span>
                </div>
                <Badge variant="outline" className="font-mono text-[11px]">
                  Scope: {ep.scope}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">{ep.description}</p>
              <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-3.5 font-mono text-[11px] text-zinc-100">
                {ep.curl}
              </pre>
            </div>
          ))}
        </div>

        {/* n8n / Zapier Integration & Webhook Verification */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h2 className="text-base font-bold">n8n / Zapier HTTP Request &amp; Inbound Triggers</h2>
            <ol className="list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">
              <li>Option A: Create an API key in Settings → API Keys and call <code className="font-mono">POST /api/v1/posts</code> with <code className="font-mono">Authorization: Bearer sk_live_...</code>.</li>
              <li>Option B: Create an Inbound Trigger in Settings → Webhooks and POST JSON directly to <code className="font-mono">/api/webhooks/inbound/:token</code> without auth headers.</li>
            </ol>
            <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-100">
{`curl -X POST "http://localhost:3000/api/webhooks/inbound/wh_in_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"caption": "Triggered via webhook!", "mode": "queue"}'`}
            </pre>
          </div>

          <div className="rounded-xl border bg-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Webhook className="h-4 w-4 text-primary" />
              <h2 className="text-base font-bold">Verify Outbound Webhook Signature</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Every outbound webhook includes <code className="font-mono">X-Signature: sha256=...</code>{" "}
              computed with HMAC-SHA256 over the raw JSON request body.
            </p>
            <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-100">
{`import crypto from "crypto";

const expected = "sha256=" + crypto
  .createHmac("sha256", process.env.WEBHOOK_SECRET)
  .update(rawBody, "utf8")
  .digest("hex");

const isValid = crypto.timingSafeEqual(
  Buffer.from(expected),
  Buffer.from(req.headers["x-signature"])
);`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
