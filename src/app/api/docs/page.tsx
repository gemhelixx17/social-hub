import Link from "next/link";
import { ArrowLeft, BookOpen, Layers, Shield, Webhook, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface DocEndpoint {
  category: "Discovery" | "Publishing & Posts" | "Channels" | "Inbox & Comments" | "Media & Analytics" | "Webhooks";
  method: "GET" | "POST" | "PATCH" | "DELETE" | "GET / POST";
  path: string;
  scope: string;
  platformScope?: string;
  description: string;
  curl: string;
}

const ENDPOINTS: DocEndpoint[] = [
  {
    category: "Discovery",
    method: "GET",
    path: "/api/v1/platforms/capabilities",
    scope: "channels:read",
    description:
      "Inspect supported platforms, formats, character/size limits, platform_options schemas, API scopes, and your key's allowed restrictions.",
    curl: `curl -X GET "http://localhost:3000/api/v1/platforms/capabilities" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Channels",
    method: "GET",
    path: "/api/v1/channels",
    scope: "channels:read",
    description: "List connected channels accessible to this API key (respects allowedChannelIds).",
    curl: `curl -X GET "http://localhost:3000/api/v1/channels" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Channels",
    method: "PATCH",
    path: "/api/v1/channels/:id",
    scope: "channels:manage",
    description: "Update a channel's posting queue slots or status.",
    curl: `curl -X PATCH "http://localhost:3000/api/v1/channels/ch_ig_demo_001" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "schedule_slots": { "days": [1,3,5], "times": ["09:00", "19:00"] } }'`,
  },
  {
    category: "Channels",
    method: "POST",
    path: "/api/v1/channels/:id/refresh",
    scope: "channels:manage",
    description: "Refresh OAuth access token via the platform adapter and emit channel.token_refreshed.",
    curl: `curl -X POST "http://localhost:3000/api/v1/channels/ch_yt_demo_004/refresh" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Publishing & Posts",
    method: "POST",
    path: "/api/v1/posts",
    scope: "posts:create",
    platformScope: "e.g. instagram:reels, youtube:shorts, threads:chain",
    description:
      "Create, publish now, schedule, or queue a multi-platform post with platform_options overrides in a single call.",
    curl: `curl -X POST "http://localhost:3000/api/v1/posts" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "channels": ["ch_ig_demo_001", "ch_yt_demo_004", "ch_th_demo_003"],
    "caption": "Product teaser v2 out now!",
    "media_urls": ["https://cdn.example.com/teaser.mp4"],
    "publish_now": true,
    "platform_options": {
      "instagram": {
        "content_type": "reels",
        "share_to_feed": true,
        "collaborators": ["@partner_brand"],
        "first_comment": "Link in bio!"
      },
      "youtube": {
        "content_type": "shorts",
        "title": "Product Teaser #Shorts",
        "privacy_status": "public",
        "tags": ["launch", "automation"]
      },
      "threads": {
        "content_type": "thread_chain",
        "reply_control": "everyone",
        "thread_items": [
          { "text": "2/ Here is how the workflow works behind the scenes." },
          { "text": "3/ Full documentation at docs.example.com" }
        ]
      }
    }
  }'`,
  },
  {
    category: "Publishing & Posts",
    method: "PATCH",
    path: "/api/v1/posts/:id",
    scope: "posts:update",
    description: "Reschedule, edit caption, target channels, or update platform_options of an existing post.",
    curl: `curl -X PATCH "http://localhost:3000/api/v1/posts/POST_ID" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "scheduled_at": "2026-12-20T09:00:00Z", "platform_options": { "youtube": { "privacy_status": "unlisted" } } }'`,
  },
  {
    category: "Publishing & Posts",
    method: "POST",
    path: "/api/v1/posts/:id/approval",
    scope: "approvals:manage",
    description: "Submit a draft for review, approve into schedule/queue, or reject with feedback note.",
    curl: `curl -X POST "http://localhost:3000/api/v1/posts/POST_ID/approval" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "action": "approve", "note": "Looks great!" }'`,
  },
  {
    category: "Publishing & Posts",
    method: "GET",
    path: "/api/v1/posts",
    scope: "posts:read",
    description: "List posts filtered by ?status=, ?channel=, or ?date=YYYY-MM-DD.",
    curl: `curl -X GET "http://localhost:3000/api/v1/posts?status=scheduled" \\
  -H "X-API-Key: sk_live_YOUR_KEY"`,
  },
  {
    category: "Publishing & Posts",
    method: "POST",
    path: "/api/v1/posts/:id/publish-now",
    scope: "posts:create",
    description: "Trigger immediate background worker publishing for a draft/scheduled/failed post.",
    curl: `curl -X POST "http://localhost:3000/api/v1/posts/POST_ID/publish-now" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Publishing & Posts",
    method: "DELETE",
    path: "/api/v1/posts/:id",
    scope: "posts:delete",
    description: "Cancel a scheduled/queued post or delete a draft.",
    curl: `curl -X DELETE "http://localhost:3000/api/v1/posts/POST_ID" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Inbox & Comments",
    method: "POST",
    path: "/api/v1/comments",
    scope: "comments:create",
    description: "Post a comment on a published platform post.",
    curl: `curl -X POST "http://localhost:3000/api/v1/comments" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "channel_id": "ch_ig_demo_001", "post_id": "ig_media_18092341", "text": "Thanks for watching!" }'`,
  },
  {
    category: "Inbox & Comments",
    method: "GET",
    path: "/api/v1/inbox",
    scope: "inbox:read",
    description: "List unified comments & DMs across authorized channels (?type=all|comment|dm&platform=...).",
    curl: `curl -X GET "http://localhost:3000/api/v1/inbox?type=all" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Inbox & Comments",
    method: "POST",
    path: "/api/v1/inbox/reply",
    scope: "inbox:reply",
    description: "Reply to a comment or send an outbound DM via channel adapter (emits comment.replied).",
    curl: `curl -X POST "http://localhost:3000/api/v1/inbox/reply" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "kind": "comment", "channel_id": "ch_ig_demo_001", "platform_post_id": "ig_media_18092341", "text": "Appreciate the support!" }'`,
  },
  {
    category: "Media & Analytics",
    method: "GET",
    path: "/api/v1/media",
    scope: "media:read",
    description: "List workspace media library assets (?folder=...&type=image|video).",
    curl: `curl -X GET "http://localhost:3000/api/v1/media?folder=campaigns" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Media & Analytics",
    method: "POST",
    path: "/api/v1/media",
    scope: "media:upload",
    description: "Upload binary media via multipart/form-data OR register a remote URL via JSON.",
    curl: `curl -X POST "http://localhost:3000/api/v1/media" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "url": "https://cdn.example.com/banner.jpg", "folder": "campaigns" }'`,
  },
  {
    category: "Media & Analytics",
    method: "GET",
    path: "/api/v1/analytics",
    scope: "analytics:read",
    description: "Fetch workspace analytics summary, daily time series, channel metrics, and top posts (?days=14).",
    curl: `curl -X GET "http://localhost:3000/api/v1/analytics?days=14" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Media & Analytics",
    method: "POST",
    path: "/api/v1/analytics/sync",
    scope: "analytics:sync",
    description: "Trigger on-demand metrics refresh across channels and published posts.",
    curl: `curl -X POST "http://localhost:3000/api/v1/analytics/sync" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`,
  },
  {
    category: "Webhooks",
    method: "GET / POST",
    path: "/api/v1/webhooks",
    scope: "webhooks:manage",
    description:
      "List or register outbound webhook endpoints with optional platforms_filter, content_types_filter, and channel_ids_filter.",
    curl: `curl -X POST "http://localhost:3000/api/v1/webhooks" \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "https://n8n.example.com/webhook/reels",
    "events": ["post.published", "post.failed"],
    "platforms_filter": ["instagram", "youtube"],
    "content_types_filter": ["reels", "shorts"]
  }'`,
  },
];

const CATEGORIES = Array.from(new Set(ENDPOINTS.map((e) => e.category)));

export default function ApiDocsPage() {
  return (
    <div className="min-h-screen bg-background px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-8">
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
              <h1 className="text-2xl font-bold tracking-tight">
                Sosmed Hub Public API v1 &amp; Full-Platform Scopes
              </h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Manage every platform &amp; content format (Reels, Shorts, Threads Chains, TikTok, FB Page),
              inbox replies, media assets, analytics, and filtered webhooks programmatically.
            </p>
          </div>
          <Link
            href="/settings/api-keys"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
          >
            Manage API Keys
          </Link>
        </div>

        {/* 3D Scope & Envelope Overview */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border bg-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Layers className="h-4 w-4 text-primary" />
              3-Dimensional API Scopes
            </div>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li>
                <strong>1. Resource Scopes:</strong> <code className="font-mono">posts:*</code>,{" "}
                <code className="font-mono">inbox:*</code>, <code className="font-mono">media:*</code>,{" "}
                <code className="font-mono">analytics:*</code>, <code className="font-mono">channels:*</code>
              </li>
              <li>
                <strong>2. Platform Formats:</strong>{" "}
                <code className="font-mono">instagram:reels</code>,{" "}
                <code className="font-mono">youtube:shorts</code>,{" "}
                <code className="font-mono">threads:chain</code>, or <code className="font-mono">*</code>
              </li>
              <li>
                <strong>3. Channel Allowlist:</strong> Optional restriction to specific channel IDs.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border bg-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Shield className="h-4 w-4 text-primary" />
              Authentication &amp; Rate Limits
            </div>
            <pre className="overflow-x-auto rounded-lg bg-secondary p-3 font-mono text-[11px]">
{`Authorization: Bearer sk_live_...
# or
X-API-Key: sk_live_...`}
            </pre>
            <p className="text-xs text-muted-foreground">
              Rate limit: <strong>100 requests / minute</strong> per key (<code className="font-mono">429</code> if exceeded).
            </p>
          </div>

          <div className="rounded-xl border bg-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Zap className="h-4 w-4 text-primary" />
              JSON Envelope &amp; 403 Errors
            </div>
            <pre className="overflow-x-auto rounded-lg bg-secondary p-3 font-mono text-[11px]">
{`{ "success": true, "data": { ... }, "error": null }

// Errors: FORBIDDEN_SCOPE |
// FORBIDDEN_PLATFORM_ACTION |
// FORBIDDEN_CHANNEL`}
            </pre>
          </div>
        </div>

        {/* Categorized Endpoints */}
        {CATEGORIES.map((category) => (
          <div key={category} className="space-y-3">
            <h2 className="border-b pb-2 text-lg font-bold">{category}</h2>
            <div className="space-y-4">
              {ENDPOINTS.filter((e) => e.category === category).map((ep) => (
                <div
                  key={`${ep.method}-${ep.path}`}
                  className="rounded-xl border bg-card p-5 space-y-3"
                >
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
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="outline" className="font-mono text-[11px]">
                        Scope: {ep.scope}
                      </Badge>
                      {ep.platformScope && (
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          {ep.platformScope}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">{ep.description}</p>
                  <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-3.5 font-mono text-[11px] text-zinc-100">
                    {ep.curl}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        ))}

        {/* Inbound Presets & Signature Verification */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h2 className="text-base font-bold">Inbound Triggers with Format Presets</h2>
            <p className="text-xs text-muted-foreground">
              Configure a default format (e.g. YouTube Shorts or Instagram Reels preset) in Settings → Webhooks,
              then POST minimal JSON without API headers:
            </p>
            <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-100">
{`curl -X POST "http://localhost:3000/api/webhooks/inbound/wh_in_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "caption": "Triggered from n8n!",
    "title": "New Automated Short",
    "media_urls": ["https://cdn.example.com/clip.mp4"],
    "mode": "queue"
  }'`}
            </pre>
          </div>

          <div className="rounded-xl border bg-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Webhook className="h-4 w-4 text-primary" />
              <h2 className="text-base font-bold">Verify Filtered Webhook Signature</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Outbound webhooks include <code className="font-mono">X-Signature: sha256=...</code> and filter cleanly by{" "}
              <code className="font-mono">platform</code>, <code className="font-mono">content_type</code>, and{" "}
              <code className="font-mono">channel_id</code>.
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
