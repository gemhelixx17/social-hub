"use client";

import React, { useEffect, useState } from "react";
import {
  Webhook,
  Plus,
  Send,
  Trash2,
  Copy,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  ALL_WEBHOOK_EVENTS,
  type WebhookDeliveryRecord,
  type WebhookEventType,
  type WebhookRecord,
} from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

interface WebhookWithDeliveries extends WebhookRecord {
  deliveries: WebhookDeliveryRecord[];
}

export default function WebhooksPage() {
  const { toast } = useToast();
  const [webhooks, setWebhooks] = useState<WebhookWithDeliveries[]>([]);
  const [loading, setLoading] = useState(true);

  const [url, setUrl] = useState("http://localhost:3000/api/webhooks/echo");
  const [events, setEvents] = useState<WebhookEventType[]>([
    "post.published",
    "post.failed",
    "post.scheduled",
  ]);
  const [creating, setCreating] = useState(false);

  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadWebhooks = async () => {
    try {
      const res = await fetch("/api/settings/webhooks");
      const data = await res.json();
      setWebhooks(data.webhooks || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWebhooks();
  }, []);

  const toggleEvent = (ev: WebhookEventType) => {
    setEvents((prev) =>
      prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/settings/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, events }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Failed to add webhook", description: data.error, variant: "error" });
        return;
      }
      toast({ title: "Webhook endpoint added", variant: "success" });
      await loadWebhooks();
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (wh: WebhookWithDeliveries) => {
    await fetch(`/api/settings/webhooks/${wh.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !wh.isActive }),
    });
    toast({
      title: wh.isActive ? "Webhook paused" : "Webhook enabled",
      variant: "info",
    });
    await loadWebhooks();
  };

  const handleTestPing = async (id: string) => {
    const res = await fetch(`/api/settings/webhooks/${id}/test`, { method: "POST" });
    if (res.ok) {
      toast({ title: "Test webhook delivered", variant: "success" });
      await loadWebhooks();
      setExpandedLogs((prev) => ({ ...prev, [id]: true }));
    } else {
      toast({ title: "Test delivery failed", variant: "error" });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this webhook endpoint?")) return;
    const res = await fetch(`/api/settings/webhooks/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Webhook removed", variant: "info" });
      await loadWebhooks();
    }
  };

  const copySecret = (id: string, secret: string) => {
    navigator.clipboard.writeText(secret);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Outbound Webhooks</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Receive signed <code className="font-mono">HMAC-SHA256</code> events in header{" "}
          <code className="font-mono">X-Signature</code> with 3 automatic retries and exponential backoff.
        </p>
      </div>

      {/* Add Webhook Form */}
      <form onSubmit={handleCreate} className="rounded-xl border bg-card p-5 space-y-4">
        <h2 className="text-base font-semibold">Register Webhook Endpoint</h2>
        <div className="space-y-1.5">
          <label className="text-xs font-medium">Endpoint URL</label>
          <Input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://your-n8n.example.com/webhook/..."
            required
          />
          <p className="text-[11px] text-muted-foreground">
            Tip: Use <code className="font-mono">http://localhost:3000/api/webhooks/echo</code> to test local deliveries immediately.
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium">Subscribed Events</label>
          <div className="flex flex-wrap gap-2">
            {ALL_WEBHOOK_EVENTS.map((ev) => {
              const active = events.includes(ev);
              return (
                <button
                  key={ev}
                  type="button"
                  onClick={() => toggleEvent(ev)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-colors ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {ev}
                </button>
              );
            })}
          </div>
        </div>

        <Button type="submit" disabled={creating || events.length === 0}>
          <Plus className="h-4 w-4" />
          {creating ? "Saving..." : "Add Webhook"}
        </Button>
      </form>

      {/* Configured Webhooks */}
      {loading ? (
        <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
          Loading webhooks...
        </div>
      ) : webhooks.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
          <Webhook className="mx-auto mb-2 h-6 w-6 opacity-50" />
          No webhooks configured yet.
        </div>
      ) : (
        <div className="space-y-4">
          {webhooks.map((wh) => {
            const secretVisible = !!revealedSecrets[wh.id];
            const logsVisible = !!expandedLogs[wh.id];
            return (
              <div key={wh.id} className="rounded-xl border bg-card p-5 space-y-4">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="truncate rounded bg-secondary px-2 py-0.5 font-mono text-xs font-semibold">
                        {wh.url}
                      </code>
                      <Badge variant={wh.isActive ? "success" : "secondary"}>
                        {wh.isActive ? "Active" : "Paused"}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {wh.events.map((ev) => (
                        <Badge key={ev} variant="outline" className="font-mono text-[10px]">
                          {ev}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-muted-foreground">Signing Secret:</span>
                      <code className="rounded bg-secondary px-2 py-0.5 font-mono text-[11px]">
                        {secretVisible ? wh.secret : "whsec_••••••••••••••••••••"}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedSecrets((p) => ({ ...p, [wh.id]: !p[wh.id] }))
                        }
                        className="text-muted-foreground hover:text-foreground"
                        title="Toggle secret visibility"
                      >
                        {secretVisible ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => copySecret(wh.id, wh.secret)}
                        className="text-muted-foreground hover:text-foreground"
                        title="Copy signing secret"
                      >
                        {copiedId === wh.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => handleTestPing(wh.id)}>
                      <Send className="h-3.5 w-3.5" />
                      Send Test Ping
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggleActive(wh)}
                    >
                      {wh.isActive ? "Pause" : "Enable"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setExpandedLogs((p) => ({ ...p, [wh.id]: !p[wh.id] }))
                      }
                    >
                      Deliveries ({wh.deliveries.length})
                      {logsVisible ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => handleDelete(wh.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {logsVisible && (
                  <div className="border-t pt-3">
                    {wh.deliveries.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No webhook deliveries recorded yet. Click &quot;Send Test Ping&quot; to test.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b bg-secondary/40 text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2">Event</th>
                              <th className="px-3 py-2">Status</th>
                              <th className="px-3 py-2">Retries</th>
                              <th className="px-3 py-2">Response</th>
                              <th className="px-3 py-2">Time</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y font-mono text-[11px]">
                            {wh.deliveries.map((d) => (
                              <tr key={d.id}>
                                <td className="px-3 py-2">{d.event}</td>
                                <td className="px-3 py-2">
                                  <Badge
                                    variant={
                                      d.statusCode && d.statusCode >= 200 && d.statusCode < 300
                                        ? "success"
                                        : "destructive"
                                    }
                                  >
                                    {d.statusCode ?? "ERR"}
                                  </Badge>
                                </td>
                                <td className="px-3 py-2">{d.retryCount}</td>
                                <td className="max-w-xs truncate px-3 py-2 text-muted-foreground">
                                  {d.response || "—"}
                                </td>
                                <td className="px-3 py-2 text-muted-foreground">
                                  {formatDateTime(d.createdAt)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
