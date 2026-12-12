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
  RefreshCw,
  Pencil,
  Eraser,
  Pause,
  Play,
  FileJson,
  RotateCcw,
  ArrowDownLeft,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ActionMenu } from "@/components/ui/action-menu";
import { PlatformGlyph, PLATFORM_META } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import {
  ALL_WEBHOOK_EVENTS,
  SUPPORTED_PLATFORMS,
  type ChannelRecord,
  type ContentType,
  type InboundWebhookRecord,
  type Platform,
  type PlatformOptionsMap,
  type WebhookDeliveryRecord,
  type WebhookEventType,
  type WebhookRecord,
} from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

interface WebhookWithDeliveries extends WebhookRecord {
  deliveries: WebhookDeliveryRecord[];
}

function parseHeadersText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k && v) out[k] = v;
    }
  }
  return out;
}

function formatHeadersText(headers?: Record<string, string>): string {
  if (!headers) return "";
  return Object.entries(headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

const FILTER_CONTENT_TYPES: ContentType[] = [
  "feed",
  "post",
  "carousel",
  "reels",
  "story",
  "shorts",
  "video",
  "text",
  "thread_chain",
  "link",
  "photo",
];

const INBOUND_PRESETS: Array<{
  id: string;
  label: string;
  contentType: ContentType;
  platformOptions: PlatformOptionsMap;
}> = [
  { id: "post", label: "Standard Post (Default)", contentType: "post", platformOptions: {} },
  {
    id: "ig_reels",
    label: "Instagram Reels Preset",
    contentType: "reels",
    platformOptions: { instagram: { content_type: "reels", share_to_feed: true } },
  },
  {
    id: "yt_shorts",
    label: "YouTube Shorts Preset",
    contentType: "shorts",
    platformOptions: { youtube: { content_type: "shorts", privacy_status: "public" } },
  },
  {
    id: "yt_video",
    label: "YouTube Long Video Preset",
    contentType: "video",
    platformOptions: { youtube: { content_type: "video", privacy_status: "public" } },
  },
  {
    id: "threads_chain",
    label: "Threads Chain (Utas)",
    contentType: "thread_chain",
    platformOptions: { threads: { content_type: "thread_chain", reply_control: "everyone" } },
  },
  {
    id: "tiktok_video",
    label: "TikTok Video Preset",
    contentType: "video",
    platformOptions: { tiktok: { content_type: "video", privacy_level: "PUBLIC_TO_EVERYONE" } },
  },
];

export default function WebhooksPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"outbound" | "inbound">("outbound");
  const [webhooks, setWebhooks] = useState<WebhookWithDeliveries[]>([]);
  const [inboundHooks, setInboundHooks] = useState<InboundWebhookRecord[]>([]);
  const [channels, setChannels] = useState<ChannelRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Outbound Add/Edit Modal
  const [showEndpointModal, setShowEndpointModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formUrl, setFormUrl] = useState("http://localhost:3000/api/webhooks/echo");
  const [formDesc, setFormDesc] = useState("");
  const [formEvents, setFormEvents] = useState<WebhookEventType[]>([
    "post.published",
    "post.failed",
    "post.scheduled",
  ]);
  const [formPlatforms, setFormPlatforms] = useState<Platform[]>([]);
  const [formContentTypes, setFormContentTypes] = useState<ContentType[]>([]);
  const [formChannelIds, setFormChannelIds] = useState<string[]>([]);
  const [formHeadersText, setFormHeadersText] = useState("");
  const [savingEndpoint, setSavingEndpoint] = useState(false);

  // Per-webhook UI state
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [testEventMap, setTestEventMap] = useState<Record<string, WebhookEventType>>({});
  const [inspectedDelivery, setInspectedDelivery] = useState<WebhookDeliveryRecord | null>(null);

  // Inbound Add Modal
  const [showInboundModal, setShowInboundModal] = useState(false);
  const [inName, setInName] = useState("");
  const [inMode, setInMode] = useState<"publish_now" | "queue" | "draft">("queue");
  const [inPresetId, setInPresetId] = useState("post");
  const [inChannelIds, setInChannelIds] = useState<string[]>([]);
  const [savingInbound, setSavingInbound] = useState(false);
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [outRes, inRes, chRes] = await Promise.all([
        fetch("/api/settings/webhooks"),
        fetch("/api/settings/webhooks/inbound"),
        fetch("/api/channels"),
      ]);
      const outData = await outRes.json();
      const inData = await inRes.json();
      const chData = await chRes.json();
      setWebhooks(outData.webhooks || []);
      setInboundHooks(inData.inboundWebhooks || []);
      const chs: ChannelRecord[] = chData.channels || [];
      setChannels(chs);
      if (inChannelIds.length === 0 && chs.length > 0) {
        setInChannelIds([chs[0].id]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const openCreateModal = () => {
    setEditingId(null);
    setFormUrl("http://localhost:3000/api/webhooks/echo");
    setFormDesc("");
    setFormEvents(["post.published", "post.failed", "post.scheduled"]);
    setFormPlatforms([]);
    setFormContentTypes([]);
    setFormChannelIds([]);
    setFormHeadersText("");
    setShowEndpointModal(true);
  };

  const openEditModal = (wh: WebhookWithDeliveries) => {
    setEditingId(wh.id);
    setFormUrl(wh.url);
    setFormDesc(wh.description || "");
    setFormEvents(wh.events);
    setFormPlatforms(wh.platformsFilter || []);
    setFormContentTypes(wh.contentTypesFilter || []);
    setFormChannelIds(wh.channelIdsFilter || []);
    setFormHeadersText(formatHeadersText(wh.customHeaders));
    setShowEndpointModal(true);
  };

  const handleSaveEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEndpoint(true);
    try {
      const payload = {
        url: formUrl.trim(),
        description: formDesc.trim() || null,
        events: formEvents,
        platformsFilter: formPlatforms,
        contentTypesFilter: formContentTypes,
        channelIdsFilter: formChannelIds,
        customHeaders: parseHeadersText(formHeadersText),
      };
      const res = await fetch(
        editingId ? `/api/settings/webhooks/${editingId}` : "/api/settings/webhooks",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Save failed", description: data.error, variant: "error" });
        return;
      }
      toast({
        title: editingId ? "Webhook updated" : "Webhook endpoint added",
        variant: "success",
      });
      setShowEndpointModal(false);
      await loadAll();
    } finally {
      setSavingEndpoint(false);
    }
  };

  const handleTestPing = async (wh: WebhookWithDeliveries) => {
    const ev = testEventMap[wh.id] || wh.events[0] || "post.published";
    const res = await fetch(`/api/settings/webhooks/${wh.id}/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: ev }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      toast({
        title: `Test ${ev} delivered (${data.statusCode})`,
        description: `${data.durationMs}ms`,
        variant: "success",
      });
    } else {
      toast({
        title: `Test ${ev} failed`,
        description: data.statusCode ? `HTTP ${data.statusCode}` : "Connection error",
        variant: "error",
      });
    }
    setExpandedLogs((p) => ({ ...p, [wh.id]: true }));
    await loadAll();
  };

  const handleReplay = async (webhookId: string, deliveryId: string) => {
    const res = await fetch(`/api/settings/webhooks/${webhookId}/replay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deliveryId }),
    });
    const data = await res.json();
    toast({
      title: data.ok ? "Delivery replayed (200)" : "Replay failed",
      description: data.durationMs ? `${data.durationMs}ms` : undefined,
      variant: data.ok ? "success" : "error",
    });
    await loadAll();
  };

  const handleClearLogs = async (webhookId: string) => {
    const res = await fetch(`/api/settings/webhooks/${webhookId}/deliveries`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast({ title: "Delivery logs cleared", variant: "info" });
      await loadAll();
    }
  };

  const handleRotateSecret = async (webhookId: string) => {
    if (!confirm("Rotate signing secret? Existing consumers must update their secret.")) return;
    const res = await fetch(`/api/settings/webhooks/${webhookId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rotateSecret: true }),
    });
    if (res.ok) {
      toast({ title: "Signing secret rotated", variant: "success" });
      setRevealedSecrets((p) => ({ ...p, [webhookId]: true }));
      await loadAll();
    }
  };

  const handleToggleActive = async (wh: WebhookWithDeliveries) => {
    await fetch(`/api/settings/webhooks/${wh.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !wh.isActive }),
    });
    toast({ title: wh.isActive ? "Webhook paused" : "Webhook enabled", variant: "info" });
    await loadAll();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this webhook endpoint?")) return;
    const res = await fetch(`/api/settings/webhooks/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Webhook removed", variant: "info" });
      await loadAll();
    }
  };

  const handleCreateInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInbound(true);
    try {
      const chosenPreset =
        INBOUND_PRESETS.find((p) => p.id === inPresetId) || INBOUND_PRESETS[0];
      const res = await fetch("/api/settings/webhooks/inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: inName.trim(),
          defaultMode: inMode,
          defaultChannelIds: inChannelIds,
          defaultContentType: chosenPreset.contentType,
          presetPlatformOptions: chosenPreset.platformOptions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Failed to create trigger", description: data.error, variant: "error" });
        return;
      }
      toast({ title: "Inbound trigger created", variant: "success" });
      setInName("");
      setShowInboundModal(false);
      await loadAll();
    } finally {
      setSavingInbound(false);
    }
  };

  const handleTestInbound = async (trigger: InboundWebhookRecord) => {
    const res = await fetch(`/api/webhooks/inbound/${trigger.token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caption: `Automated post via "${trigger.name}" inbound webhook`,
        mode: trigger.defaultMode,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      toast({
        title: "Inbound trigger fired!",
        description: `Created post ${data.data?.post_id} (${data.data?.status})`,
        variant: "success",
      });
      await loadAll();
    } else {
      toast({
        title: "Trigger failed",
        description: data.error?.message || "Check default channels",
        variant: "error",
      });
    }
  };

  const getInboundUrl = (token: string) => {
    if (typeof window === "undefined") return `/api/webhooks/inbound/${token}`;
    return `${window.location.origin}/api/webhooks/inbound/${token}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Webhooks &amp; Automation</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage HMAC-signed outbound event endpoints and inbound trigger URLs for n8n / Zapier.
          </p>
        </div>

        <Button
          onClick={() =>
            tab === "outbound" ? openCreateModal() : setShowInboundModal(true)
          }
        >
          <Plus className="h-4 w-4" />
          {tab === "outbound" ? "Add Endpoint" : "New Inbound Trigger"}
        </Button>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl border bg-card p-1">
        <button
          type="button"
          onClick={() => setTab("outbound")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
            tab === "outbound"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Webhook className="h-3.5 w-3.5" />
          Outbound Endpoints ({webhooks.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("inbound")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
            tab === "inbound"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <ArrowDownLeft className="h-3.5 w-3.5" />
          Inbound Triggers ({inboundHooks.length})
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">
          Loading webhooks...
        </div>
      ) : tab === "outbound" ? (
        webhooks.length === 0 ? (
          <div className="rounded-xl border bg-card p-12 text-center">
            <Webhook className="mx-auto h-7 w-7 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-semibold">No outbound webhooks configured</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Add an endpoint to receive real-time HMAC-SHA256 signed events.
            </p>
            <Button size="sm" className="mt-4" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" />
              Add Endpoint
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {webhooks.map((wh) => {
              const secretVisible = !!revealedSecrets[wh.id];
              const logsVisible = !!expandedLogs[wh.id];
              const selectedTestEvent =
                testEventMap[wh.id] || wh.events[0] || "post.published";

              return (
                <div key={wh.id} className="rounded-xl border bg-card p-5 space-y-4">
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {wh.description || "Webhook Endpoint"}
                        </span>
                        <Badge variant={wh.isActive ? "success" : "secondary"}>
                          {wh.isActive ? "Active" : "Paused"}
                        </Badge>
                        <Badge variant="outline">{wh.events.length} events</Badge>
                        {(wh.platformsFilter?.length || 0) > 0 && (
                          <Badge variant="outline" className="text-[10px]">
                            Platforms: {wh.platformsFilter.join(", ")}
                          </Badge>
                        )}
                        {(wh.contentTypesFilter?.length || 0) > 0 && (
                          <Badge variant="outline" className="text-[10px]">
                            Formats: {wh.contentTypesFilter.join(", ")}
                          </Badge>
                        )}
                        {(wh.channelIdsFilter?.length || 0) > 0 && (
                          <Badge variant="outline" className="text-[10px]">
                            {wh.channelIdsFilter.length} channels filtered
                          </Badge>
                        )}
                      </div>

                      <code className="block truncate rounded-lg bg-secondary/70 px-2.5 py-1.5 font-mono text-xs">
                        {wh.url}
                      </code>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>Secret:</span>
                        <code className="rounded bg-secondary px-2 py-0.5 font-mono text-[11px] text-foreground">
                          {secretVisible ? wh.secret : "whsec_••••••••••••"}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSecrets((p) => ({ ...p, [wh.id]: !p[wh.id] }))
                          }
                          className="hover:text-foreground"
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
                          onClick={() => {
                            navigator.clipboard.writeText(wh.secret);
                            toast({ title: "Signing secret copied", variant: "success" });
                          }}
                          className="hover:text-foreground"
                          title="Copy signing secret"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Clean Primary Action + Overflow */}
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <div className="flex items-center overflow-hidden rounded-lg border bg-background">
                        <select
                          value={selectedTestEvent}
                          onChange={(e) =>
                            setTestEventMap((p) => ({
                              ...p,
                              [wh.id]: e.target.value as WebhookEventType,
                            }))
                          }
                          className="h-8 bg-transparent px-2 font-mono text-[11px] focus:outline-none"
                        >
                          {ALL_WEBHOOK_EVENTS.map((ev) => (
                            <option key={ev} value={ev}>
                              {ev}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 rounded-none border-l px-2.5"
                          onClick={() => void handleTestPing(wh)}
                        >
                          <Send className="h-3 w-3" />
                          Test
                        </Button>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setExpandedLogs((p) => ({ ...p, [wh.id]: !p[wh.id] }))
                        }
                      >
                        Logs ({wh.deliveries.length})
                        {logsVisible ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </Button>

                      <ActionMenu
                        items={[
                          {
                            label: "Edit Endpoint & Events",
                            icon: <Pencil className="h-3.5 w-3.5" />,
                            onClick: () => openEditModal(wh),
                          },
                          {
                            label: wh.isActive ? "Pause Endpoint" : "Enable Endpoint",
                            icon: wh.isActive ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            ),
                            onClick: () => void handleToggleActive(wh),
                          },
                          {
                            label: "Rotate Signing Secret",
                            icon: <RefreshCw className="h-3.5 w-3.5" />,
                            onClick: () => void handleRotateSecret(wh.id),
                          },
                          {
                            label: "Clear Delivery Logs",
                            icon: <Eraser className="h-3.5 w-3.5" />,
                            disabled: wh.deliveries.length === 0,
                            onClick: () => void handleClearLogs(wh.id),
                          },
                          {
                            label: "Delete Endpoint",
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            destructive: true,
                            dividerBefore: true,
                            onClick: () => void handleDelete(wh.id),
                          },
                        ]}
                      />
                    </div>
                  </div>

                  {logsVisible && (
                    <div className="border-t pt-3">
                      {wh.deliveries.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No deliveries recorded yet. Select an event above and click Test.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b bg-secondary/40 text-muted-foreground">
                              <tr>
                                <th className="px-3 py-2">Event</th>
                                <th className="px-3 py-2">Status</th>
                                <th className="px-3 py-2">Latency</th>
                                <th className="px-3 py-2">Retries</th>
                                <th className="px-3 py-2">Time</th>
                                <th className="px-3 py-2 text-right">Actions</th>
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
                                  <td className="px-3 py-2 text-muted-foreground">
                                    {d.durationMs !== null ? `${d.durationMs}ms` : "—"}
                                  </td>
                                  <td className="px-3 py-2">{d.retryCount}</td>
                                  <td className="px-3 py-2 text-muted-foreground">
                                    {formatDateTime(d.createdAt)}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 px-2 text-[11px]"
                                        onClick={() => setInspectedDelivery(d)}
                                      >
                                        <FileJson className="h-3 w-3" />
                                        Inspect
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 px-2 text-[11px]"
                                        onClick={() => void handleReplay(wh.id, d.id)}
                                      >
                                        <RotateCcw className="h-3 w-3" />
                                        Replay
                                      </Button>
                                    </div>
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
        )
      ) : inboundHooks.length === 0 ? (
        <div className="rounded-xl border bg-card p-12 text-center">
          <ArrowDownLeft className="mx-auto h-7 w-7 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-semibold">No inbound triggers yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Create an inbound webhook URL so n8n or Zapier can trigger posts directly.
          </p>
          <Button size="sm" className="mt-4" onClick={() => setShowInboundModal(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Inbound Trigger
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {inboundHooks.map((tr) => {
            const fullUrl = getInboundUrl(tr.token);
            return (
              <div key={tr.id} className="rounded-xl border bg-card p-5 space-y-3">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{tr.name}</span>
                      <Badge variant={tr.isActive ? "success" : "secondary"}>
                        {tr.isActive ? "Active" : "Paused"}
                      </Badge>
                      <Badge variant="outline" className="capitalize">
                        Mode: {tr.defaultMode.replace("_", " ")}
                      </Badge>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        Format: {tr.defaultContentType || "post"}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {tr.triggerCount} triggers
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <code className="flex-1 truncate rounded-lg bg-secondary/70 px-2.5 py-1.5 font-mono text-xs">
                        POST {fullUrl}
                      </code>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          navigator.clipboard.writeText(fullUrl);
                          setCopiedTokenId(tr.id);
                          setTimeout(() => setCopiedTokenId(null), 1500);
                        }}
                      >
                        {copiedTokenId === tr.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy URL
                      </Button>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button size="sm" onClick={() => void handleTestInbound(tr)}>
                      <Send className="h-3.5 w-3.5" />
                      Test Trigger
                    </Button>
                    <ActionMenu
                      items={[
                        {
                          label: tr.isActive ? "Pause Trigger" : "Enable Trigger",
                          icon: tr.isActive ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          ),
                          onClick: async () => {
                            await fetch(`/api/settings/webhooks/inbound/${tr.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ isActive: !tr.isActive }),
                            });
                            await loadAll();
                          },
                        },
                        {
                          label: "Copy cURL Example",
                          icon: <Copy className="h-3.5 w-3.5" />,
                          onClick: () => {
                            const curl = `curl -X POST "${fullUrl}" -H "Content-Type: application/json" -d '{"caption":"Hello from n8n!"}'`;
                            navigator.clipboard.writeText(curl);
                            toast({ title: "cURL command copied", variant: "success" });
                          },
                        },
                        {
                          label: "Delete Trigger",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          destructive: true,
                          dividerBefore: true,
                          onClick: async () => {
                            if (!confirm("Delete this inbound trigger?")) return;
                            await fetch(`/api/settings/webhooks/inbound/${tr.id}`, {
                              method: "DELETE",
                            });
                            await loadAll();
                          },
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Outbound Add/Edit Modal */}
      <Modal
        open={showEndpointModal}
        onClose={() => setShowEndpointModal(false)}
        title={editingId ? "Edit Webhook Endpoint" : "Add Outbound Webhook"}
        description="Events are signed with HMAC-SHA256 in the X-Signature header."
      >
        <form onSubmit={handleSaveEndpoint} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Label / Description</label>
            <Input
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="e.g. n8n Production Pipeline"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Endpoint URL</label>
            <Input
              type="url"
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder="http://localhost:3000/api/webhooks/echo"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">Subscribed Events</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_WEBHOOK_EVENTS.map((ev) => {
                const active = formEvents.includes(ev);
                return (
                  <button
                    key={ev}
                    type="button"
                    onClick={() =>
                      setFormEvents((prev) =>
                        prev.includes(ev) ? prev.filter((i) => i !== ev) : [...prev, ev]
                      )
                    }
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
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

          <div className="space-y-2 rounded-lg border bg-background/60 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">
                Optional Filters (leave empty to receive all)
              </span>
              {(formPlatforms.length > 0 ||
                formContentTypes.length > 0 ||
                formChannelIds.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setFormPlatforms([]);
                    setFormContentTypes([]);
                    setFormChannelIds([]);
                  }}
                  className="text-[11px] text-primary hover:underline"
                >
                  Reset filters
                </button>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-[11px] text-muted-foreground">Platforms</p>
              <div className="flex flex-wrap gap-1.5">
                {SUPPORTED_PLATFORMS.map((p) => {
                  const active = formPlatforms.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() =>
                        setFormPlatforms((prev) =>
                          prev.includes(p) ? prev.filter((i) => i !== p) : [...prev, p]
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card text-muted-foreground"
                      }`}
                    >
                      <PlatformGlyph platform={p} className="h-3 w-3 shrink-0" />
                      {PLATFORM_META[p].name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-[11px] text-muted-foreground">Content Formats</p>
              <div className="flex flex-wrap gap-1.5">
                {FILTER_CONTENT_TYPES.map((ct) => {
                  const active = formContentTypes.includes(ct);
                  return (
                    <button
                      key={ct}
                      type="button"
                      onClick={() =>
                        setFormContentTypes((prev) =>
                          prev.includes(ct) ? prev.filter((i) => i !== ct) : [...prev, ct]
                        )
                      }
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card text-muted-foreground"
                      }`}
                    >
                      {ct}
                    </button>
                  );
                })}
              </div>
            </div>

            {channels.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] text-muted-foreground">Specific Channels</p>
                <div className="flex flex-wrap gap-1.5">
                  {channels.map((ch) => {
                    const active = formChannelIds.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() =>
                          setFormChannelIds((prev) =>
                            prev.includes(ch.id)
                              ? prev.filter((i) => i !== ch.id)
                              : [...prev, ch.id]
                          )
                        }
                        className={`rounded-md border px-2 py-0.5 text-[11px] ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground"
                        }`}
                      >
                        @{ch.username} ({ch.platform})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Custom Headers (optional, Key: Value per line)</label>
            <Textarea
              rows={2}
              value={formHeadersText}
              onChange={(e) => setFormHeadersText(e.target.value)}
              placeholder="X-Custom-Auth: my-token"
              className="font-mono text-xs"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowEndpointModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={savingEndpoint || formEvents.length === 0}>
              {savingEndpoint ? "Saving..." : editingId ? "Save Changes" : "Create Endpoint"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Inbound Create Modal */}
      <Modal
        open={showInboundModal}
        onClose={() => setShowInboundModal(false)}
        title="New Inbound Webhook Trigger"
        description="POST JSON payloads directly to this unique URL without needing an API key header."
      >
        <form onSubmit={handleCreateInbound} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Trigger Name</label>
            <Input
              value={inName}
              onChange={(e) => setInName(e.target.value)}
              placeholder="e.g. Zapier Blog RSS Auto-Post"
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Default Action Mode</label>
            <Select
              value={inMode}
              onChange={(e) =>
                setInMode(e.target.value as "publish_now" | "queue" | "draft")
              }
            >
              <option value="queue">Add to Next Queue Slot</option>
              <option value="publish_now">Publish Immediately</option>
              <option value="draft">Save as Draft</option>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Default Format &amp; Platform Preset</label>
            <Select
              value={inPresetId}
              onChange={(e) => setInPresetId(e.target.value)}
            >
              {INBOUND_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Default Target Channels</label>
            <div className="flex flex-wrap gap-1.5">
              {channels.map((ch) => {
                const active = inChannelIds.includes(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() =>
                      setInChannelIds((prev) =>
                        prev.includes(ch.id)
                          ? prev.filter((id) => id !== ch.id)
                          : [...prev, ch.id]
                      )
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground"
                    }`}
                  >
                    {ch.displayName} ({ch.platform})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setShowInboundModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingInbound || inChannelIds.length === 0}>
              {savingInbound ? "Creating..." : "Create Trigger"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delivery Payload Inspector Modal */}
      <Modal
        open={Boolean(inspectedDelivery)}
        onClose={() => setInspectedDelivery(null)}
        title="Webhook Delivery Inspector"
        description={
          inspectedDelivery
            ? `${inspectedDelivery.event} · HTTP ${inspectedDelivery.statusCode ?? "ERR"}`
            : undefined
        }
      >
        {inspectedDelivery && (
          <div className="space-y-4">
            <div>
              <p className="mb-1 text-xs font-semibold text-muted-foreground">Request Payload</p>
              <pre className="max-h-60 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-100">
                {JSON.stringify(inspectedDelivery.payload, null, 2)}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold text-muted-foreground">
                Endpoint Response
              </p>
              <pre className="max-h-40 overflow-auto rounded-lg bg-secondary p-3 font-mono text-[11px]">
                {inspectedDelivery.response || "(empty response body)"}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
