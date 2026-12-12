import Link from "next/link";
import { Inbox, MessageSquare, ArrowUpRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function InboxPlaceholderPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">Unified Inbox</h1>
            <Badge variant="outline">Phase 2 · Coming Soon</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            View and reply to comments and DMs from Instagram, Facebook, Threads, YouTube, and TikTok in one stream.
          </p>
        </div>
        <Link href="/api/docs">
          <Button variant="outline" size="sm">
            Comments API Ready
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border bg-card p-6 lg:col-span-2">
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
              <Inbox className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold">Unified Engage UI Coming Soon</h2>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Database tables (<code className="font-mono">comments</code>,{" "}
              <code className="font-mono">messages</code>) and adapter methods are already in place.
              You can already post and list comments programmatically via{" "}
              <code className="font-mono">POST /api/v1/comments</code>.
            </p>
            <Button className="mt-5" disabled>
              <MessageSquare className="h-4 w-4" />
              Sync Comments (Coming Soon)
            </Button>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-5 space-y-3">
          <h3 className="text-sm font-semibold">Architecture Readiness</h3>
          <ul className="space-y-2 text-xs text-muted-foreground">
            <li>• Prisma tables: `comments` &amp; `messages`</li>
            <li>• Adapter methods: `comment()` &amp; `listComments()`</li>
            <li>• Public API: `POST /api/v1/comments` &amp; `GET /api/v1/comments`</li>
            <li>• Webhook event: `comment.received`</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
