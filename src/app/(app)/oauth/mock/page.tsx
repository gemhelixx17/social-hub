"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck, ArrowLeft, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { PlatformBadge } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import type { ChannelRecord, Platform } from "@/lib/db/types";
import { PLATFORM_LIMITS } from "@/lib/platforms/constraints";

function MockOAuthForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();

  const platform = (searchParams.get("platform") || "facebook") as Platform;
  const cfg = PLATFORM_LIMITS[platform] || PLATFORM_LIMITS.facebook;

  const [username, setUsername] = useState(`studio.${platform}`);
  const [displayName, setDisplayName] = useState(`Studio ${cfg.displayName}`);
  const [accountType, setAccountType] = useState<
    "business" | "creator" | "personal" | "page" | "channel"
  >(
    platform === "facebook"
      ? "page"
      : platform === "youtube"
      ? "channel"
      : "business"
  );
  const [fbPages, setFbPages] = useState<ChannelRecord[]>([]);
  const [selectedFbPageId, setSelectedFbPageId] = useState("");
  const [loadingPages, setLoadingPages] = useState(platform === "instagram");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (platform === "instagram") {
      fetch("/api/channels")
        .then((r) => r.json())
        .then((data) => {
          const pages = (data.channels || []).filter(
            (c: ChannelRecord) => c.platform === "facebook"
          );
          setFbPages(pages);
          if (pages.length > 0) {
            setSelectedFbPageId(pages[0].platformUserId);
          }
        })
        .finally(() => setLoadingPages(false));
    }
  }, [platform]);

  const handleAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const linkedPage = fbPages.find((p) => p.platformUserId === selectedFbPageId);
      const res = await fetch(`/api/oauth/${platform}/callback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          displayName,
          accountType,
          linkedFacebookPageId: linkedPage?.platformUserId,
          linkedFacebookPageName: linkedPage?.displayName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Connection blocked",
          description: data.error || "OAuth failed",
          variant: "error",
        });
        return;
      }
      toast({
        title: `${cfg.displayName} connected`,
        description: `@${username} added to your workspace`,
        variant: "success",
      });
      router.push("/channels");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const missingFbPage = platform === "instagram" && !loadingPages && fbPages.length === 0;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Link
        href="/channels"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Channels
      </Link>

      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <div>
              <h1 className="text-base font-bold">Mock OAuth Consent</h1>
              <p className="text-xs text-muted-foreground">
                Simulating official OAuth redirect &amp; encrypted token storage
              </p>
            </div>
          </div>
          <PlatformBadge platform={platform} />
        </div>

        <p className="mt-4 rounded-lg bg-secondary/70 p-3 text-xs text-muted-foreground">
          {cfg.oauthNote}
        </p>

        {missingFbPage ? (
          <div className="mt-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
            <div className="flex items-start gap-2 text-sm font-semibold text-amber-800 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              Facebook Page Required First
            </div>
            <p className="text-xs text-muted-foreground">
              Meta Graph API requires Instagram Business accounts to be linked to a Facebook Page.
              Connect a Facebook Page first, then return to link your Instagram account.
            </p>
            <Button
              onClick={() => router.push("/api/oauth/facebook/authorize")}
              size="sm"
            >
              Connect Facebook Page First
            </Button>
          </div>
        ) : (
          <form onSubmit={handleAuthorize} className="mt-5 space-y-4">
            {platform === "instagram" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium">
                  Linked Facebook Page (Required by Meta)
                </label>
                <Select
                  value={selectedFbPageId}
                  onChange={(e) => setSelectedFbPageId(e.target.value)}
                  required
                >
                  {fbPages.map((page) => (
                    <option key={page.id} value={page.platformUserId}>
                      {page.displayName} (@{page.username})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Channel Handle / Username</label>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. mybrand.studio"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Display Name</label>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="My Brand Studio"
                required
              />
            </div>

            {(platform === "instagram" || platform === "tiktok" || platform === "threads") && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium">
                  Account Type (test Business vs Personal validation)
                </label>
                <Select
                  value={accountType}
                  onChange={(e) =>
                    setAccountType(
                      e.target.value as "business" | "creator" | "personal" | "page" | "channel"
                    )
                  }
                >
                  <option value="business">Business Account (Supported)</option>
                  <option value="creator">Creator Account (Supported)</option>
                  <option value="personal">Personal Account (Triggers API warning)</option>
                </Select>
              </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <Button type="submit" className="flex-1" disabled={submitting}>
                {submitting ? "Approving & Encrypting..." : "Approve Permissions & Connect"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/channels")}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function MockOAuthPage() {
  return (
    <Suspense fallback={<div className="py-12 text-sm text-muted-foreground">Loading OAuth...</div>}>
      <MockOAuthForm />
    </Suspense>
  );
}
