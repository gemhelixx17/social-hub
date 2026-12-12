"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Plus, Copy, RefreshCw, Ban, BookOpen, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ALL_API_SCOPES, type ApiKeyScope, type ApiKeyUsageLogRecord } from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

interface SafeApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export default function ApiKeysPage() {
  const { toast } = useToast();
  const [keys, setKeys] = useState<SafeApiKey[]>([]);
  const [logs, setLogs] = useState<ApiKeyUsageLogRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiKeyScope[]>([...ALL_API_SCOPES]);
  const [expiresAt, setExpiresAt] = useState("");
  const [creating, setCreating] = useState(false);

  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadData = async () => {
    try {
      const res = await fetch("/api/settings/api-keys");
      const data = await res.json();
      setKeys(data.apiKeys || []);
      setLogs(data.usageLogs || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleScope = (scope: ApiKeyScope) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/settings/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          scopes,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Failed to create API key", description: data.error, variant: "error" });
        return;
      }
      setName("");
      setExpiresAt("");
      setRevealedSecret(data.secretKey);
      toast({ title: "API key created", description: "Copy it now — it will only be shown once.", variant: "success" });
      await loadData();
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (id: string, action: "revoke" | "regenerate") => {
    if (action === "revoke" && !confirm("Revoke this API key? Automations using it will stop working.")) {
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
      toast({ title: "API key regenerated", description: "Copy your new secret key now.", variant: "success" });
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
          <h1 className="text-2xl font-bold tracking-tight">API Keys</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create scoped <code className="font-mono">sk_live_...</code> keys for n8n, Zapier, Make, or custom scripts.
            Rate limit: 100 req/min per key.
          </p>
        </div>
        <Link href="/api/docs">
          <Button variant="outline" size="sm">
            <BookOpen className="h-4 w-4" />
            API Documentation
          </Button>
        </Link>
      </div>

      {/* One-time secret banner */}
      {revealedSecret && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
              Save your API Key now — it will not be shown again
            </p>
            <Button size="sm" variant="ghost" onClick={() => setRevealedSecret(null)}>
              Dismiss
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 rounded-lg border bg-card px-3 py-2 font-mono text-xs break-all">
              {revealedSecret}
            </code>
            <Button size="sm" onClick={copySecret}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy Key"}
            </Button>
          </div>
        </div>
      )}

      {/* Create Key Form */}
      <form onSubmit={handleCreate} className="rounded-xl border bg-card p-5 space-y-4">
        <h2 className="text-base font-semibold">Create New API Key</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Key Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='e.g. "n8n Production", "Zapier"'
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Expiration (Optional)</label>
            <Input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium">Scopes</label>
          <div className="flex flex-wrap gap-2">
            {ALL_API_SCOPES.map((scope) => {
              const active = scopes.includes(scope);
              return (
                <button
                  key={scope}
                  type="button"
                  onClick={() => toggleScope(scope)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-colors ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {scope}
                </button>
              );
            })}
          </div>
        </div>

        <Button type="submit" disabled={creating || scopes.length === 0}>
          <Plus className="h-4 w-4" />
          {creating ? "Generating..." : "Generate API Key"}
        </Button>
      </form>

      {/* Existing Keys */}
      <div className="rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="text-base font-semibold">Workspace API Keys</h2>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-muted-foreground">Loading keys...</div>
        ) : keys.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            <KeyRound className="mx-auto mb-2 h-6 w-6 opacity-50" />
            No API keys created yet.
          </div>
        ) : (
          <div className="divide-y">
            {keys.map((k) => (
              <div
                key={k.id}
                className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm">{k.name}</span>
                    <code className="rounded bg-secondary px-2 py-0.5 font-mono text-xs">
                      {k.keyPrefix}...
                    </code>
                    <Badge variant={k.isActive ? "success" : "destructive"}>
                      {k.isActive ? "Active" : "Revoked"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {k.scopes.map((s) => (
                      <Badge key={s} variant="outline" className="font-mono text-[10px]">
                        {s}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Created: {formatDateTime(k.createdAt)} · Last used:{" "}
                    {formatDateTime(k.lastUsedAt)} · Expires:{" "}
                    {k.expiresAt ? formatDateTime(k.expiresAt) : "Never"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleAction(k.id, "regenerate")}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Regenerate
                  </Button>
                  {k.isActive && (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleAction(k.id, "revoke")}
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Revoke
                    </Button>
                  )}
                </div>
              </div>
            ))}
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
    </div>
  );
}
