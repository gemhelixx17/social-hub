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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
  const [showConnectPicker, setShowConnectPicker] = useState(false);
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

  const startOAuth = (platform: Platform) => {
    window.location.href = `/api/oauth/${platform}/authorize`;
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
            Connect multiple accounts per platform and manage posting schedules &amp; OAuth tokens.
          </p>
        </div>
        <Button onClick={() => setShowConnectPicker((v) => !v)}>
          <Plus className="h-4 w-4" />
          Connect New Channel
        </Button>
      </div>

      {/* Meta Documentation Helper Banner */}
      <div className="rounded-xl border border-primary/25 bg-accent/50 p-4">
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-foreground">
              Meta Connection Flow (Facebook Page → Instagram Business)
            </p>
            <p className="text-muted-foreground">
              Meta&apos;s official Graph API requires connecting a <strong>Facebook Page first</strong>.
              Your <strong>Instagram Business / Creator</strong> account is discovered and linked through
              that Facebook Page. Personal Instagram accounts cannot publish via API.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant={hasFacebookPage ? "success" : "warning"}>
                {hasFacebookPage ? "1. Facebook Page Connected" : "1. Connect Facebook Page First"}
              </Badge>
              <span className="text-muted-foreground">→</span>
              <Badge variant="outline">2. Link Instagram Business Account</Badge>
            </div>
          </div>
        </div>
      </div>

      {/* Connect New Channel Picker */}
      {showConnectPicker && (
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Select a Platform to Connect</h2>
              <p className="text-xs text-muted-foreground">
                Phase 1 supports 5 official platform integrations. Multiple accounts per platform allowed.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setShowConnectPicker(false)}>
              Close
            </Button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {SUPPORTED_PLATFORMS.map((platform) => {
              const cfg = PLATFORM_LIMITS[platform];
              const igBlocked = platform === "instagram" && !hasFacebookPage;
              return (
                <div
                  key={platform}
                  className="flex flex-col justify-between rounded-xl border bg-background/60 p-4"
                >
                  <div>
                    <PlatformBadge platform={platform} />
                    <p className="mt-2.5 text-xs text-muted-foreground">{cfg.oauthNote}</p>
                  </div>
                  <Button
                    size="sm"
                    className="mt-4 w-full"
                    variant={igBlocked ? "outline" : "default"}
                    onClick={() => startOAuth(platform)}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {igBlocked ? "Connect FB First" : `Connect ${cfg.displayName}`}
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Connected Channels List */}
      {loading ? (
        <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">
          Loading channels...
        </div>
      ) : channels.length === 0 ? (
        <div className="rounded-xl border bg-card p-12 text-center">
          <p className="text-base font-semibold">No channels connected yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Click &quot;Connect New Channel&quot; above to authorize your first social account.
          </p>
          <Button className="mt-4" onClick={() => setShowConnectPicker(true)}>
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

            return (
              <div key={ch.id} className="rounded-xl border bg-card p-5">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="flex items-start gap-3.5">
                    <PlatformIcon platform={ch.platform} className="mt-0.5 h-10 w-10 text-xs" />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold">{ch.displayName}</span>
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
                          {ch.status === "connected" && <CheckCircle2 className="h-3 w-3" />}
                          {ch.status !== "connected" && <AlertTriangle className="h-3 w-3" />}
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

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>ID: {ch.platformUserId}</span>
                        <span>Expires: {formatDateTime(ch.tokenExpiresAt)}</span>
                        {ch.metadata.linkedFacebookPageName && (
                          <span>
                            Linked FB Page: <strong>{ch.metadata.linkedFacebookPageName}</strong>
                          </span>
                        )}
                      </div>

                      {isPersonalWarning && (
                        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          Warning: {PLATFORM_LIMITS[ch.platform].displayName} requires Business/Creator
                          account for API publishing.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openScheduleEditor(ch)}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Queue Slots ({slots.times.length}/day)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === ch.id}
                      onClick={() => handleRefreshToken(ch.id)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh Token
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => startOAuth(ch.platform)}
                    >
                      Reconnect
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleSimulateExpiry(ch)}
                      title="Toggle expired status for testing"
                    >
                      {ch.status === "connected" ? "Test Expiry" : "Mark Active"}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busyId === ch.id}
                      onClick={() => handleDisconnect(ch.id, ch.displayName)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Disconnect
                    </Button>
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
                                prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort()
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
