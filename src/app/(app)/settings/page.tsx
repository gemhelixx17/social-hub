"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Lock, Trash2, Sparkles, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { AiProviderType } from "@/lib/db/types";

const TIMEZONES = [
  "UTC",
  "Asia/Jakarta",
  "Asia/Singapore",
  "Asia/Tokyo",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Australia/Sydney",
];

export default function SettingsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [workspaceName, setWorkspaceName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // AI Writer Settings
  const [aiProvider, setAiProvider] = useState<AiProviderType>("gemini");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [geminiHint, setGeminiHint] = useState<string | null>(null);
  const [geminiSource, setGeminiSource] = useState<string>("none");
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState("https://api.openai.com/v1");
  const [openaiApiKey, setOpenaiApiKey] = useState("");
  const [openaiModel, setOpenaiModel] = useState("gpt-4o-mini");
  const [openaiHint, setOpenaiHint] = useState<string | null>(null);
  const [openaiSource, setOpenaiSource] = useState<string>("none");
  const [savingAi, setSavingAi] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiSample, setAiSample] = useState<string | null>(null);

  const applyAiMeta = (ai: {
    provider?: AiProviderType;
    geminiModel?: string;
    geminiKeyHint?: string | null;
    geminiKeySource?: string;
    openaiBaseUrl?: string;
    openaiModel?: string;
    openaiKeyHint?: string | null;
    openaiKeySource?: string;
  }) => {
    if (ai.provider) setAiProvider(ai.provider);
    if (ai.geminiModel) setGeminiModel(ai.geminiModel);
    setGeminiHint(ai.geminiKeyHint ?? null);
    setGeminiSource(ai.geminiKeySource || "none");
    if (ai.openaiBaseUrl) setOpenaiBaseUrl(ai.openaiBaseUrl);
    if (ai.openaiModel) setOpenaiModel(ai.openaiModel);
    setOpenaiHint(ai.openaiKeyHint ?? null);
    setOpenaiSource(ai.openaiKeySource || "none");
  };

  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me").then((r) => r.json()),
      fetch("/api/settings/ai").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([data, aiData]) => {
        if (data.user) {
          setName(data.user.name);
          setEmail(data.user.email);
          setTimezone(data.user.timezone || "UTC");
        }
        if (data.workspace) {
          setWorkspaceName(data.workspace.name);
        }
        if (aiData?.ai) {
          applyAiMeta(aiData.ai);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/settings/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, timezone, workspaceName }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Save failed", description: data.error, variant: "error" });
        return;
      }
      toast({ title: "Profile updated", variant: "success" });
      router.refresh();
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const res = await fetch("/api/settings/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Password update failed", description: data.error, variant: "error" });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      toast({ title: "Password changed", variant: "success" });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSaveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    try {
      const res = await fetch("/api/settings/ai", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: aiProvider,
          geminiApiKey: geminiApiKey.trim() || undefined,
          geminiModel: geminiModel.trim() || "gemini-2.5-flash",
          openaiBaseUrl: openaiBaseUrl.trim() || undefined,
          openaiApiKey: openaiApiKey.trim() || undefined,
          openaiModel: openaiModel.trim() || "gpt-4o-mini",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Failed to save AI settings", description: data.error, variant: "error" });
        return;
      }
      if (data.ai) applyAiMeta(data.ai);
      setGeminiApiKey("");
      setOpenaiApiKey("");
      toast({ title: "AI Writer settings saved", variant: "success" });
    } finally {
      setSavingAi(false);
    }
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiSample(null);
    try {
      const res = await fetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: aiProvider,
          geminiApiKey: geminiApiKey.trim() || undefined,
          geminiModel: geminiModel.trim() || undefined,
          openaiBaseUrl: openaiBaseUrl.trim() || undefined,
          openaiApiKey: openaiApiKey.trim() || undefined,
          openaiModel: openaiModel.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast({
          title: "AI connection test failed",
          description: data.error || "Check your API key or Base URL",
          variant: "error",
        });
        return;
      }
      setAiSample(data.sample?.caption || "Connected cleanly.");
      toast({
        title: `AI connected (${data.provider} · ${data.model})`,
        variant: "success",
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleClearAiKey = async (which: "gemini" | "openai") => {
    const res = await fetch("/api/settings/ai", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: aiProvider,
        ...(which === "gemini" ? { clearGeminiKey: true } : { clearOpenaiKey: true }),
      }),
    });
    const data = await res.json();
    if (res.ok && data.ai) {
      applyAiMeta(data.ai);
      toast({ title: "Saved API key cleared", variant: "info" });
    }
  };

  const handleDisconnectAccount = async () => {
    if (!confirm("Are you sure you want to delete your account and workspace? This cannot be undone.")) {
      return;
    }
    const res = await fetch("/api/settings/account", { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Account deleted", variant: "info" });
      router.push("/login");
      router.refresh();
    } else {
      toast({ title: "Failed to delete account", variant: "error" });
    }
  };

  if (loading) {
    return <div className="py-12 text-sm text-muted-foreground">Loading settings...</div>;
  }

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Account & Workspace Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your profile, default scheduling timezone, security, and workspace lifecycle.
        </p>
      </div>

      {/* Profile Form */}
      <form onSubmit={handleSaveProfile} className="space-y-4 rounded-xl border bg-card p-6">
        <h2 className="text-base font-semibold">Profile & Workspace</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Full Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Email</label>
            <Input value={email} disabled />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Workspace Name</label>
            <Input
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Default Timezone</label>
            <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <Button type="submit" disabled={savingProfile}>
          <Save className="h-4 w-4" />
          {savingProfile ? "Saving..." : "Save Changes"}
        </Button>
      </form>

      {/* Change Password */}
      <form onSubmit={handleChangePassword} className="space-y-4 rounded-xl border bg-card p-6">
        <h2 className="text-base font-semibold">Change Password</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Current Password</label>
            <Input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">New Password (min 8 chars)</label>
            <Input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>
        </div>
        <Button type="submit" variant="outline" disabled={savingPassword}>
          <Lock className="h-4 w-4" />
          {savingPassword ? "Updating..." : "Update Password"}
        </Button>
      </form>

      {/* AI Writer Provider Configuration */}
      <form
        id="ai-writer"
        onSubmit={handleSaveAi}
        className="space-y-4 rounded-xl border bg-card p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold">AI Writer Configuration</h2>
          </div>
          <Badge variant="outline" className="font-mono text-[11px]">
            Active: {aiProvider === "gemini" ? `Gemini (${geminiModel})` : `OpenAI-Compatible (${openaiModel})`}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          Connect Google Gemini (<code className="font-mono">GEMINI_API_KEY</code>) or any custom OpenAI-compatible API
          (OpenAI, OpenRouter, Groq, DeepSeek, Ollama). Keys are encrypted at rest with AES-256-GCM.
        </p>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setAiProvider("gemini")}
            className={`rounded-xl border p-3.5 text-left transition-colors ${
              aiProvider === "gemini"
                ? "border-primary bg-accent/60"
                : "bg-background hover:bg-secondary/40"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Google Gemini</span>
              {geminiSource !== "none" && <Badge variant="success">Key Ready</Badge>}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Free tier via Google AI Studio (gemini-2.5-flash)
            </p>
          </button>

          <button
            type="button"
            onClick={() => setAiProvider("openai_compatible")}
            className={`rounded-xl border p-3.5 text-left transition-colors ${
              aiProvider === "openai_compatible"
                ? "border-primary bg-accent/60"
                : "bg-background hover:bg-secondary/40"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Custom OpenAI-Compatible</span>
              {openaiSource !== "none" && <Badge variant="success">Key Ready</Badge>}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              OpenAI, OpenRouter, Groq, DeepSeek, LiteLLM, Ollama
            </p>
          </button>
        </div>

        {aiProvider === "gemini" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">Gemini API Key</label>
                {geminiSource === "workspace" && (
                  <button
                    type="button"
                    onClick={() => void handleClearAiKey("gemini")}
                    className="text-[11px] text-red-600 hover:underline"
                  >
                    Remove saved key
                  </button>
                )}
              </div>
              <Input
                type="password"
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                placeholder={
                  geminiHint
                    ? `Saved (${geminiSource}): ${geminiHint}`
                    : "AIza..."
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Gemini Model</label>
              <Input
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                placeholder="gemini-2.5-flash"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "OpenAI", url: "https://api.openai.com/v1", model: "gpt-4o-mini" },
                { label: "OpenRouter", url: "https://openrouter.ai/api/v1", model: "google/gemini-2.5-flash" },
                { label: "Groq", url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
                { label: "DeepSeek", url: "https://api.deepseek.com/v1", model: "deepseek-chat" },
                { label: "Ollama Local", url: "http://localhost:11434/v1", model: "llama3.1" },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setOpenaiBaseUrl(preset.url);
                    setOpenaiModel(preset.model);
                  }}
                  className="rounded-md border bg-secondary/40 px-2.5 py-1 text-[11px] font-medium hover:bg-secondary"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium">OpenAI-Compatible Base URL</label>
                <Input
                  type="url"
                  value={openaiBaseUrl}
                  onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium">API Key</label>
                  {openaiSource === "workspace" && (
                    <button
                      type="button"
                      onClick={() => void handleClearAiKey("openai")}
                      className="text-[11px] text-red-600 hover:underline"
                    >
                      Remove saved key
                    </button>
                  )}
                </div>
                <Input
                  type="password"
                  value={openaiApiKey}
                  onChange={(e) => setOpenaiApiKey(e.target.value)}
                  placeholder={
                    openaiHint
                      ? `Saved (${openaiSource}): ${openaiHint}`
                      : "sk-..."
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Model Name</label>
                <Input
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  placeholder="gpt-4o-mini"
                />
              </div>
            </div>
          </div>
        )}

        {aiSample && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
            <p className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Live AI Response Sample:
            </p>
            <p className="whitespace-pre-wrap text-foreground">{aiSample}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={savingAi}>
            <Save className="h-4 w-4" />
            {savingAi ? "Saving..." : "Save AI Settings"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={testingAi}
            onClick={() => void handleTestAi()}
          >
            <Sparkles className="h-4 w-4 text-primary" />
            {testingAi ? "Testing..." : "Test Connection"}
          </Button>
        </div>
      </form>

      {/* Danger Zone */}
      <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-6">
        <h2 className="text-base font-semibold text-red-700 dark:text-red-300">
          Disconnect & Delete Account
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Permanently removes your user account, workspace, connected channel tokens, API keys, and posts.
        </p>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="mt-4"
          onClick={handleDisconnectAccount}
        >
          <Trash2 className="h-4 w-4" />
          Delete Account
        </Button>
      </div>
    </div>
  );
}
