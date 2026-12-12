"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Lock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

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

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.user) {
          setName(data.user.name);
          setEmail(data.user.email);
          setTimezone(data.user.timezone || "UTC");
        }
        if (data.workspace) {
          setWorkspaceName(data.workspace.name);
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
