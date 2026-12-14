"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Plus,
  RefreshCw,
  Trash2,
  Link2,
  Info,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ActionMenu } from "@/components/ui/action-menu";
import { PlatformBadge, PlatformIcon } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import type { ChannelRecord, Platform } from "@/lib/db/types";
import { SUPPORTED_PLATFORMS } from "@/lib/db/types";
import { PLATFORM_LIMITS } from "@/lib/platforms/constraints";
import { formatDateTime } from "@/lib/utils";

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function ChannelsContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [channels, setChannels] = useState<ChannelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [showMetaDetails, setShowMetaDetails] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [scheduleDays, setScheduleDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [scheduleTimesText, setScheduleTimesText] = useState("09:00, 13:00, 19:00");
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadChannels = async () => {
    try {
      const res = await fetch("/api/channels");
      const data = await res.json();
      setChannels(data.channels || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadChannels();
    const connected = searchParams.get("connected");
    const err = searchParams.get("error");
    if (connected) {
      toast({ title: `Connected ${connected}`, variant: "success" });
    }
    if (err) {
      toast({ title: "OAuth Error", description: err, variant: "error" });
    }
  }, [searchParams, toast]);

  const hasFacebookPage = channels.some((c) => c.platform === "facebook");

  const startOAuth = (platform: Platform, mode?: "direct" | "facebook") => {
    const qs = mode ? `?mode=${encodeURIComponent(mode)}` : "";
    window.location.href = `/api/oauth/${platform}/authorize${qs}`;
  };

  const getReconnectMode = (ch: ChannelRecord): "direct" | "facebook" | undefined => {
    if (ch.platform !== "instagram") return undefined;
    return ch.metadata.oauthProvider === "facebook_page" || ch.metadata.linkedFacebookPageId
      ? "facebook"
      : "direct";
  };

  const handleRefreshToken = async (channelId: string) => {
    setBusyId(channelId);
    try {
      const res = await fetch(`/api/channels/${channelId}/refresh`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Refresh failed", description: data.error, variant: "error" });
      } else {
        toast({ title: "Access token refreshed", variant: "success" });
      }
      await loadChannels();
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnect = async (channelId: string, name: string) => {
    if (!confirm(`Disconnect ${name}? Scheduled posts targeting only this channel will fail.`)) {
      return;
    }
    setBusyId(channelId);
    try {
      const res = await fetch(`/api/channels/${channelId}`, { method: "DELETE" });
      if (res.ok) {
        toast({ title: "Channel disconnected", description: name, variant: "info" });
        await loadChannels();
      } else {
        toast({ title: "Failed to disconnect", variant: "error" });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSimulateExpiry = async (ch: ChannelRecord) => {
    const nextStatus = ch.status === "connected" ? "expired" : "connected";
    await fetch(`/api/channels/${ch.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    toast({
      title: `Channel marked ${nextStatus}`,
      description: "Test token refresh or reconnect flow",
      variant: "info",
    });
    await loadChannels();
  };

  const openScheduleEditor = (ch: ChannelRecord) => {
    const slots = ch.metadata.scheduleSlots || {
      days: [1, 2, 3, 4, 5],
      times: ["09:00", "13:00", "19:00"],
    };
    setScheduleDays(slots.days);
    setScheduleTimesText(slots.times.join(", "));
    setEditingScheduleId(editingScheduleId === ch.id ? null : ch.id);
  };

  const saveScheduleSlots = async (channelId: string) => {
    const times = scheduleTimesText
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^\d{2}:\d{2}$/.test(s));

    if (times.length === 0 || scheduleDays.length === 0) {
      toast({
        title: "Invalid schedule",
        description: "Pick at least 1 day and enter HH:mm times (e.g. 09:00, 13:00)",
        variant: "error",
      });
      return;
    }

    const res = await fetch(`/api/channels/${channelId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scheduleSlots: { days: scheduleDays, times } }),
    });
    if (res.ok) {
      toast({ title: "Queue schedule updated", variant: "success" });
      setEditingScheduleId(null);
      await loadChannels();
    } else {
      toast({ title: "Failed to save schedule", variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Connected Channels</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage social accounts, queue posting slots, and OAuth token health.
          </p>
        </div>
        <Button onClick={() => setShowConnectModal(true)}>
          <Plus className="h-4 w-4" />
          Connect New Channel
        </Button>
      </div>

      {/* Compact Meta Connection Helper */}
      <div className="rounded-xl border border-primary/20 bg-accent/40 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-primary" />
            <span className="font-medium text-foreground">
              Instagram &amp; Threads dapat langsung connect dengan akunnya sendiri (tanpa perlu
              Facebook Page).
            </span>
            <Badge variant={hasFacebookPage ? "success" : "secondary"}>
              {hasFacebookPage ? "FB Page Connected" : "Direct IG Ready"}
            </Badge>
          </div>
          <button
            type="button"
            onClick={() => setShowMetaDetails((v) => !v)}
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            {showMetaDetails ? "Hide details" : "How Meta & tester invites work"}
            {showMetaDetails ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
        {showMetaDetails && (
          <p className="mt-2 border-t border-primary/15 pt-2 text-xs text-muted-foreground">
            Akun Instagram Professional (Creator / Business) dan Threads bisa login langsung tanpa
            terkait Facebook Page. Selama Meta App masih mode Development, pastikan undangan penguji
            sudah di-Accept di instagram.com/accounts/manage_access dan threads.net/settings/account.
            Opsi login Instagram via Facebook Page juga tetap tersedia jika akun sudah tertaut ke
            Page.
          </p>
        )}
      </div>

      {/* Connect Channel Modal */}
      <Modal
        open={showConnectModal}
        onClose={() => setShowConnectModal(false)}
        title="Connect a Social Channel"
        description="Authorize an official integration. Multiple accounts per platform are supported."
        className="max-w-2xl"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SUPPORTED_PLATFORMS.map((platform) => {
            const cfg = PLATFORM_LIMITS[platform];
            return (
              <div
                key={platform}
                className="flex flex-col justify-between rounded-xl border bg-background/70 p-4"
              >
                <div>
                  <PlatformBadge platform={platform} />
                  <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{cfg.oauthNote}</p>
                </div>
                {platform === "instagram" ? (
                  <div className="mt-4 flex flex-col gap-2">
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() => startOAuth("instagram", "direct")}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Connect Instagram (Direct)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => startOAuth("instagram", "facebook")}
                    >
                      Via Facebook Page
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    className="mt-4 w-full"
                    onClick={() => startOAuth(platform)}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Connect {cfg.displayName}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </Modal>

      {/* Connected Channels List */}
      {loading ? (
        <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">
          Loading channels...
        </div>
      ) : channels.length === 0 ? (
        <div className="rounded-xl border bg-card p-12 text-center">
          <p className="text-base font-semibold">No channels connected yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Click &quot;Connect New Channel&quot; to authorize your first social account.
          </p>
          <Button className="mt-4" onClick={() => setShowConnectModal(true)}>
            <Plus className="h-4 w-4" />
            Connect New Channel
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {channels.map((ch) => {
            const slots = ch.metadata.scheduleSlots || {
              days: [1, 2, 3, 4, 5],
              times: ["09:00", "13:00", "19:00"],
            };
            const isPersonalWarning =
              (ch.platform === "instagram" || ch.platform === "tiktok") &&
              ch.metadata.accountType === "personal";
            const needsAttention = ch.status !== "connected";

            return (
              <div key={ch.id} className="rounded-xl border bg-card p-4 sm:p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <PlatformIcon platform={ch.platform} className="mt-0.5 h-10 w-10" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold sm:text-base">
                          {ch.displayName}
                        </span>
                        <span className="text-xs text-muted-foreground">@{ch.username}</span>
                        <Badge
                          variant={
                            ch.status === "connected"
                              ? "success"
                              : ch.status === "expired"
                              ? "warning"
                              : "destructive"
                          }
                        >
                          {ch.status === "connected" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {ch.status === "connected"
                            ? "Connected"
                            : ch.status === "expired"
                            ? "Expired"
                            : "Needs Reconnect"}
                        </Badge>
                        {ch.metadata.accountType && (
                          <Badge variant="outline" className="capitalize">
                            {ch.metadata.accountType}
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>Queue: {slots.times.length} slots/day</span>
                        <span>·</span>
                        <span>Expires {formatDateTime(ch.tokenExpiresAt)}</span>
                        {ch.metadata.linkedFacebookPageName ? (
                          <>
                            <span>·</span>
                            <span>via {ch.metadata.linkedFacebookPageName}</span>
                          </>
                        ) : ch.platform === "instagram" ? (
                          <>
                            <span>·</span>
                            <span>Direct IG Login</span>
                          </>
                        ) : null}
                      </div>

                      {isPersonalWarning && (
                        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          {PLATFORM_LIMITS[ch.platform].displayName} API requires a Business or
                          Creator account.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Single Primary Action + Clean Overflow Menu */}
                  <div className="flex shrink-0 items-center gap-2">
                    {needsAttention ? (
                      <Button size="sm" onClick={() => startOAuth(ch.platform, getReconnectMode(ch))}>
                        Reconnect
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openScheduleEditor(ch)}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Queue Slots
                      </Button>
                    )}

                    <ActionMenu
                      items={[
                        {
                          label: "Edit Queue Slots",
                          icon: <Clock className="h-3.5 w-3.5" />,
                          onClick: () => openScheduleEditor(ch),
                        },
                        {
                          label: "Refresh Token",
                          icon: <RefreshCw className="h-3.5 w-3.5" />,
                          disabled: busyId === ch.id,
                          onClick: () => void handleRefreshToken(ch.id),
                        },
                        {
                          label: "Reconnect OAuth",
                          icon: <Link2 className="h-3.5 w-3.5" />,
                          onClick: () => startOAuth(ch.platform, getReconnectMode(ch)),
                        },
                        {
                          label:
                            ch.status === "connected" ? "Simulate Token Expiry" : "Mark Active",
                          icon: <AlertTriangle className="h-3.5 w-3.5" />,
                          onClick: () => void handleSimulateExpiry(ch),
                        },
                        {
                          label: "Disconnect Channel",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          destructive: true,
                          dividerBefore: true,
                          disabled: busyId === ch.id,
                          onClick: () => void handleDisconnect(ch.id, ch.displayName),
                        },
                      ]}
                    />
                  </div>
                </div>

                {/* Inline Queue Schedule Editor */}
                {editingScheduleId === ch.id && (
                  <div className="mt-4 border-t pt-4">
                    <p className="text-xs font-semibold">
                      Weekly Auto-Queue Schedule ({ch.displayName})
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {DAY_LABELS.map((label, idx) => {
                        const active = scheduleDays.includes(idx);
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() =>
                              setScheduleDays((prev) =>
                                prev.includes(idx)
                                  ? prev.filter((d) => d !== idx)
                                  : [...prev, idx].sort()
                              )
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "bg-background text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        value={scheduleTimesText}
                        onChange={(e) => setScheduleTimesText(e.target.value)}
                        placeholder="09:00, 13:00, 19:00"
                        className="max-w-xs font-mono text-xs"
                      />
                      <Button size="sm" onClick={() => saveScheduleSlots(ch.id)}>
                        Save Queue Slots
                      </Button>
                    </div>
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

export default function ChannelsPage() {
  return (
    <Suspense fallback={<div className="py-12 text-sm text-muted-foreground">Loading channels...</div>}>
      <ChannelsContent />
    </Suspense>
  );
}
