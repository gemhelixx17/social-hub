"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  KeyRound,
  Plus,
  Copy,
  RefreshCw,
  Ban,
  BookOpen,
  Check,
  Pencil,
  Shield,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ActionMenu } from "@/components/ui/action-menu";
import { PlatformGlyph, PLATFORM_META } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import {
  ALL_API_SCOPES,
  SUPPORTED_PLATFORMS,
  type ApiKeyScope,
  type ApiKeyUsageLogRecord,
  type ChannelRecord,
  type Platform,
  type PlatformActionScope,
} from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

interface SafeApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  platformScopes?: PlatformActionScope[];
  allowedChannelIds?: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

const RESOURCE_SCOPE_GROUPS: Array<{ label: string; scopes: ApiKeyScope[] }> = [
  {
    label: "Publishing & Approvals",
    scopes: ["posts:create", "posts:read", "posts:update", "posts:delete", "approvals:manage"],
  },
  {
    label: "Comments & Inbox",
    scopes: ["comments:create", "comments:read", "inbox:read", "inbox:reply"],
  },
  {
    label: "Media & Analytics",
    scopes: ["media:upload", "media:read", "media:delete", "analytics:read", "analytics:sync"],
  },
  {
    label: "Channels & Webhooks",
    scopes: ["channels:read", "channels:manage", "webhooks:manage"],
  },
];

const PLATFORM_FORMAT_OPTIONS: Record<Platform, PlatformActionScope[]> = {
  instagram: [
    "instagram:*",
    "instagram:feed",
    "instagram:carousel",
    "instagram:reels",
    "instagram:story",
  ],
  facebook: [
    "facebook:*",
    "facebook:post",
    "facebook:carousel",
    "facebook:reels",
    "facebook:story",
    "facebook:link",
  ],
  threads: [
    "threads:*",
    "threads:text",
    "threads:post",
    "threads:carousel",
    "threads:chain",
  ],
  youtube: ["youtube:*", "youtube:shorts", "youtube:video"],
  tiktok: ["tiktok:*", "tiktok:video", "tiktok:photo"],
};

interface KeyPreset {
  id: string;
  label: string;
  scopes: ApiKeyScope[];
  platformScopes: PlatformActionScope[];
}

const KEY_PRESETS: KeyPreset[] = [
  {
    id: "full",
    label: "Full Access",
    scopes: [...ALL_API_SCOPES],
    platformScopes: ["*"],
  },
  {
    id: "publisher",
    label: "n8n / Zapier Publisher",
    scopes: [
      "channels:read",
      "posts:create",
      "posts:read",
      "posts:update",
      "media:upload",
      "media:read",
      "webhooks:manage",
    ],
    platformScopes: ["*"],
  },
  {
    id: "short_video",
    label: "Short-Form Video Bot",
    scopes: ["channels:read", "posts:create", "posts:read", "media:upload"],
    platformScopes: ["instagram:reels", "facebook:reels", "youtube:shorts", "tiktok:video"],
  },
  {
    id: "inbox",
    label: "Inbox & Comment Bot",
    scopes: ["channels:read", "comments:read", "comments:create", "inbox:read", "inbox:reply"],
    platformScopes: ["*"],
  },
  {
    id: "analytics",
    label: "Read-Only Analytics",
    scopes: ["channels:read", "posts:read", "analytics:read"],
    platformScopes: ["*"],
  },
];

export default function ApiKeysPage() {
  const { toast } = useToast();
  const [keys, setKeys] = useState<SafeApiKey[]>([]);
  const [logs, setLogs] = useState<ApiKeyUsageLogRecord[]>([]);
  const [channels, setChannels] = useState<ChannelRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiKeyScope[]>([...ALL_API_SCOPES]);
  const [allPlatforms, setAllPlatforms] = useState(true);
  const [platformScopes, setPlatformScopes] = useState<PlatformActionScope[]>([]);
  const [allChannels, setAllChannels] = useState(true);
  const [allowedChannelIds, setAllowedChannelIds] = useState<string[]>([]);
  const [expiresAt, setExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);

  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadData = async () => {
    try {
      const res = await fetch("/api/settings/api-keys");
      const data = await res.json();
      setKeys(data.apiKeys || []);
      setLogs(data.usageLogs || []);
      setChannels(data.channels || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    setEditingKeyId(null);
    setName("");
    setScopes([...ALL_API_SCOPES]);
    setAllPlatforms(true);
    setPlatformScopes([]);
    setAllChannels(true);
    setAllowedChannelIds([]);
    setExpiresAt("");
    setModalOpen(true);
  };

  const openEditModal = (k: SafeApiKey) => {
    setEditingKeyId(k.id);
    setName(k.name);
    setScopes([...k.scopes]);
    const pScopes = k.platformScopes || ["*"];
    const isWildcard = pScopes.length === 0 || pScopes.includes("*");
    setAllPlatforms(isWildcard);
    setPlatformScopes(isWildcard ? [] : pScopes);
    const chIds = k.allowedChannelIds || [];
    setAllChannels(chIds.length === 0);
    setAllowedChannelIds(chIds);
    setExpiresAt("");
    setModalOpen(true);
  };

  const applyPreset = (preset: KeyPreset) => {
    setScopes([...preset.scopes]);
    if (preset.platformScopes.includes("*")) {
      setAllPlatforms(true);
      setPlatformScopes([]);
    } else {
      setAllPlatforms(false);
      setPlatformScopes([...preset.platformScopes]);
    }
  };

  const toggleScope = (scope: ApiKeyScope) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const togglePlatformScope = (ps: PlatformActionScope) => {
    setAllPlatforms(false);
    setPlatformScopes((prev) =>
      prev.includes(ps) ? prev.filter((item) => item !== ps) : [...prev, ps]
    );
  };

  const toggleChannelId = (id: string) => {
    setAllChannels(false);
    setAllowedChannelIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scopes.length === 0) {
      toast({ title: "Select at least 1 resource scope", variant: "error" });
      return;
    }

    const effectivePlatformScopes: PlatformActionScope[] =
      allPlatforms || platformScopes.length === 0 ? ["*"] : platformScopes;
    const effectiveChannels = allChannels ? [] : allowedChannelIds;

    setSaving(true);
    try {
      if (editingKeyId) {
        const res = await fetch(`/api/settings/api-keys/${editingKeyId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            name,
            scopes,
            platformScopes: effectivePlatformScopes,
            allowedChannelIds: effectiveChannels,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast({ title: "Failed to update key", description: data.error, variant: "error" });
          return;
        }
        toast({ title: "API key scopes updated", variant: "success" });
        setModalOpen(false);
        await loadData();
      } else {
        const res = await fetch("/api/settings/api-keys", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            scopes,
            platformScopes: effectivePlatformScopes,
            allowedChannelIds: effectiveChannels,
            expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast({ title: "Failed to create API key", description: data.error, variant: "error" });
          return;
        }
        setModalOpen(false);
        setRevealedSecret(data.secretKey);
        toast({
          title: "API key created",
          description: "Copy it now — it will only be shown once.",
          variant: "success",
        });
        await loadData();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAction = async (id: string, action: "revoke" | "regenerate") => {
    if (
      action === "revoke" &&
      !confirm("Revoke this API key? Automations using it will stop working.")
    ) {
      return;
    }
    const res = await fetch(`/api/settings/api-keys/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Action failed", description: data.error, variant: "error" });
      return;
    }
    if (data.secretKey) {
      setRevealedSecret(data.secretKey);
      toast({
        title: "API key regenerated",
        description: "Copy your new secret key now.",
        variant: "success",
      });
    } else {
      toast({ title: "API key revoked", variant: "info" });
    }
    await loadData();
  };

  const copySecret = () => {
    if (!revealedSecret) return;
    navigator.clipboard.writeText(revealedSecret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">API Keys &amp; Scopes</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Scoped <code className="font-mono">sk_live_...</code> keys with 3D permissions:
            Resource actions, Platform formats (Reels, Shorts, Threads Chain), and Channel allowlist.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/api/docs">
            <Button variant="outline" size="sm">
              <BookOpen className="h-4 w-4" />
              API Docs
            </Button>
          </Link>
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Generate API Key
          </Button>
        </div>
      </div>

      {/* One-time secret banner */}
      {revealedSecret && (
        <div className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
              Save your API Key now — it will not be shown again
            </p>
            <Button size="sm" variant="ghost" onClick={() => setRevealedSecret(null)}>
              Dismiss
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 break-all rounded-lg border bg-card px-3 py-2 font-mono text-xs">
              {revealedSecret}
            </code>
            <Button size="sm" onClick={copySecret}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy Key"}
            </Button>
          </div>
        </div>
      )}

      {/* Existing Keys */}
      <div className="rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="text-base font-semibold">Workspace API Keys</h2>
          <span className="text-xs text-muted-foreground">Rate limit: 100 req/min per key</span>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-muted-foreground">Loading keys...</div>
        ) : keys.length === 0 ? (
          <div className="space-y-3 p-10 text-center text-sm text-muted-foreground">
            <KeyRound className="mx-auto h-7 w-7 opacity-40" />
            <p>No API keys created yet.</p>
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Create First API Key
            </Button>
          </div>
        ) : (
          <div className="divide-y">
            {keys.map((k) => {
              const pScopes = k.platformScopes?.length ? k.platformScopes : ["*"];
              const chCount = k.allowedChannelIds?.length || 0;
              return (
                <div
                  key={k.id}
                  className="flex flex-col justify-between gap-4 px-5 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{k.name}</span>
                      <code className="rounded bg-secondary px-2 py-0.5 font-mono text-xs">
                        {k.keyPrefix}...
                      </code>
                      <Badge variant={k.isActive ? "success" : "destructive"}>
                        {k.isActive ? "Active" : "Revoked"}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="gap-1 text-[11px]">
                        <Shield className="h-3 w-3" />
                        {k.scopes.length} resource scopes
                      </Badge>
                      {pScopes.includes("*") ? (
                        <Badge variant="outline" className="text-[11px]">
                          All Platforms (*)
                        </Badge>
                      ) : (
                        pScopes.slice(0, 4).map((ps) => (
                          <Badge key={ps} variant="outline" className="font-mono text-[10px]">
                            {ps}
                          </Badge>
                        ))
                      )}
                      {!pScopes.includes("*") && pScopes.length > 4 && (
                        <Badge variant="outline" className="text-[10px]">
                          +{pScopes.length - 4} formats
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-[11px]">
                        {chCount === 0 ? "All Channels" : `${chCount} allowed channel${chCount > 1 ? "s" : ""}`}
                      </Badge>
                    </div>

                    <p className="text-[11px] text-muted-foreground">
                      Created: {formatDateTime(k.createdAt)} · Last used:{" "}
                      {formatDateTime(k.lastUsedAt)} · Expires:{" "}
                      {k.expiresAt ? formatDateTime(k.expiresAt) : "Never"}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openEditModal(k)}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Scopes
                    </Button>
                    <ActionMenu
                      items={[
                        {
                          label: "Edit Scopes & Allowlist",
                          icon: <Pencil className="h-3.5 w-3.5" />,
                          onClick: () => openEditModal(k),
                        },
                        {
                          label: "Regenerate Secret",
                          icon: <RefreshCw className="h-3.5 w-3.5" />,
                          onClick: () => handleAction(k.id, "regenerate"),
                        },
                        ...(k.isActive
                          ? [
                              {
                                label: "Revoke Key",
                                icon: <Ban className="h-3.5 w-3.5" />,
                                destructive: true,
                                dividerBefore: true,
                                onClick: () => handleAction(k.id, "revoke"),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Usage Logs */}
      <div className="rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="text-base font-semibold">Recent API Key Usage</h2>
        </div>
        {logs.length === 0 ? (
          <div className="p-6 text-xs text-muted-foreground">
            No API requests recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-secondary/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Endpoint</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">IP</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y font-mono">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2 font-semibold">{log.method}</td>
                    <td className="px-4 py-2">{log.endpoint}</td>
                    <td className="px-4 py-2">
                      <Badge variant={log.statusCode < 400 ? "success" : "destructive"}>
                        {log.statusCode}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{log.ip || "—"}</td>
                    <td className="px-4 py-2 text-muted-foreground">
                      {formatDateTime(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit 3D Scopes Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingKeyId ? "Edit API Key Scopes" : "Generate Scoped API Key"}
        description="Control what resources, platform formats, and channels this API key can manage."
        className="max-w-2xl"
      >
        <form onSubmit={handleSaveModal} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Key Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder='e.g. "n8n Shorts Pipeline"'
                required
              />
            </div>
            {!editingKeyId && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Expiration (Optional)</label>
                <Input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
            )}
          </div>

          {/* Quick Presets */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Quick Role Presets</label>
            <div className="flex flex-wrap gap-1.5">
              {KEY_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="rounded-lg border bg-secondary/40 px-2.5 py-1 text-xs font-medium hover:bg-secondary"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Dimension 1: Resource Scopes */}
          <div className="space-y-2.5 rounded-xl border bg-background/60 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">1. Resource Scopes</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setScopes([...ALL_API_SCOPES])}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setScopes(["channels:read"])}
                  className="text-[11px] text-muted-foreground hover:underline"
                >
                  Minimal
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {RESOURCE_SCOPE_GROUPS.map((group) => (
                <div key={group.label} className="space-y-1.5">
                  <p className="text-[11px] font-medium text-muted-foreground">{group.label}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.scopes.map((scope) => {
                      const active = scopes.includes(scope);
                      return (
                        <button
                          key={scope}
                          type="button"
                          onClick={() => toggleScope(scope)}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {scope}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Dimension 2: Platform & Format Action Scopes */}
          <div className="space-y-2.5 rounded-xl border bg-background/60 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">2. Platform &amp; Format Access</span>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={allPlatforms}
                  onChange={(e) => {
                    setAllPlatforms(e.target.checked);
                    if (e.target.checked) setPlatformScopes([]);
                  }}
                />
                Allow all platforms &amp; formats (*)
              </label>
            </div>
            {!allPlatforms && (
              <div className="space-y-2.5 pt-1">
                {SUPPORTED_PLATFORMS.map((platform) => (
                  <div key={platform} className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex w-24 items-center gap-1.5 text-xs font-medium">
                      <PlatformGlyph platform={platform} className="h-3.5 w-3.5 shrink-0" />
                      {PLATFORM_META[platform].name}
                    </span>
                    {PLATFORM_FORMAT_OPTIONS[platform].map((ps) => {
                      const active = platformScopes.includes(ps);
                      return (
                        <button
                          key={ps}
                          type="button"
                          onClick={() => togglePlatformScope(ps)}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {ps.split(":")[1]}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Dimension 3: Channel Whitelist */}
          <div className="space-y-2 rounded-xl border bg-background/60 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">3. Channel Allowlist</span>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={allChannels}
                  onChange={(e) => {
                    setAllChannels(e.target.checked);
                    if (e.target.checked) setAllowedChannelIds([]);
                  }}
                />
                All workspace channels
              </label>
            </div>
            {!allChannels && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {channels.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No channels connected yet.</p>
                ) : (
                  channels.map((ch) => {
                    const active = allowedChannelIds.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => toggleChannelId(ch.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <PlatformGlyph platform={ch.platform} className="h-3.5 w-3.5 shrink-0" />
                        @{ch.username}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t pt-3">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || scopes.length === 0}>
              {saving
                ? "Saving..."
                : editingKeyId
                  ? "Save Scope Changes"
                  : "Generate API Key"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
