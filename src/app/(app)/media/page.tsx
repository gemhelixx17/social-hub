"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Upload,
  Search,
  Copy,
  Trash2,
  FolderInput,
  PenSquare,
  FolderOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ActionMenu } from "@/components/ui/action-menu";
import { useToast } from "@/components/ui/toast";
import type { MediaAssetRecord } from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MediaLibraryPage() {
  const router = useRouter();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [assets, setAssets] = useState<MediaAssetRecord[]>([]);
  const [folders, setFolders] = useState<string[]>(["default", "campaigns", "studio"]);
  const [activeFolder, setActiveFolder] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const loadMedia = async () => {
    try {
      const params = new URLSearchParams();
      if (activeFolder !== "all") params.set("folder", activeFolder);
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/media?${params.toString()}`);
      const data = await res.json();
      setAssets(data.assets || []);
      if (Array.isArray(data.folders)) setFolders(data.folders);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMedia();
  }, [activeFolder, typeFilter, query]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const formData = new FormData();
      Array.from(files).forEach((f) => formData.append("file", f));
      const res = await fetch("/api/uploads", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Upload failed", description: data.error, variant: "error" });
        return;
      }
      toast({ title: `Uploaded ${data.files?.length || 1} asset(s)`, variant: "success" });
      await loadMedia();
    } finally {
      setUploading(false);
    }
  };

  const handleMoveFolder = async (asset: MediaAssetRecord) => {
    const next = window.prompt("Move asset to folder:", asset.folder);
    if (!next || !next.trim()) return;
    const res = await fetch(`/api/media/${asset.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder: next.trim().toLowerCase() }),
    });
    if (res.ok) {
      toast({ title: `Moved to "${next.trim()}"`, variant: "success" });
      await loadMedia();
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Remove this asset from Media Library?")) return;
    const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Asset deleted", variant: "info" });
      await loadMedia();
    }
  };

  const useInComposer = (asset: MediaAssetRecord) => {
    const isVideo = asset.mimeType.startsWith("video/");
    const params = new URLSearchParams({
      mediaUrl: asset.url,
      mediaType: isVideo ? "video" : "image",
      mediaName: asset.filename,
    });
    router.push(`/create?${params.toString()}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Media Library</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Organize reusable images and videos across folders and attach them in one click.
          </p>
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
            className="hidden"
            onChange={(e) => void handleUpload(e.target.files)}
          />
          <Button onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            <Upload className="h-4 w-4" />
            {uploading ? "Uploading..." : "Upload Media"}
          </Button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 md:flex-row md:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveFolder("all")}
            className={`rounded-lg border px-3 py-1 text-xs font-medium ${
              activeFolder === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            All Folders
          </button>
          {folders.map((folder) => (
            <button
              key={folder}
              type="button"
              onClick={() => setActiveFolder(folder)}
              className={`rounded-lg border px-3 py-1 text-xs font-medium capitalize ${
                activeFolder === folder
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {folder}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border bg-background p-0.5 text-xs">
            {(["all", "image", "video"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-md px-2.5 py-1 capitalize ${
                  typeFilter === t ? "bg-secondary font-semibold text-foreground" : "text-muted-foreground"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search filename..."
              className="pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">
          Loading media assets...
        </div>
      ) : assets.length === 0 ? (
        <div className="rounded-xl border bg-card p-12 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-muted-foreground/50" />
          <p className="mt-3 text-base font-semibold">No media assets found</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Upload JPG, PNG, WebP, MP4, or MOV files to reuse across campaigns.
          </p>
          <Button className="mt-4" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" />
            Upload First Asset
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {assets.map((asset) => {
            const isVideo = asset.mimeType.startsWith("video/");
            return (
              <div
                key={asset.id}
                className="flex flex-col overflow-hidden rounded-xl border bg-card shadow-sm"
              >
                <div className="relative aspect-[4/3] bg-secondary">
                  {isVideo ? (
                    <video src={asset.url} className="h-full w-full object-cover" muted />
                  ) : (
                    <img
                      src={asset.url}
                      alt={asset.filename}
                      className="h-full w-full object-cover"
                    />
                  )}
                  <Badge
                    variant="secondary"
                    className="absolute left-2.5 top-2.5 bg-black/65 text-[10px] text-white border-transparent"
                  >
                    {isVideo ? "VIDEO" : "IMAGE"}
                  </Badge>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                  <div>
                    <p className="truncate text-xs font-semibold text-foreground" title={asset.filename}>
                      {asset.filename}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {asset.folder} · {formatBytes(asset.sizeBytes)} ·{" "}
                      {formatDateTime(asset.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      onClick={() => useInComposer(asset)}
                    >
                      <PenSquare className="h-3.5 w-3.5" />
                      Use in Post
                    </Button>
                    <ActionMenu
                      items={[
                        {
                          label: "Copy Public URL",
                          icon: <Copy className="h-3.5 w-3.5" />,
                          onClick: () => {
                            navigator.clipboard.writeText(asset.url);
                            toast({ title: "URL copied to clipboard", variant: "success" });
                          },
                        },
                        {
                          label: "Move to Folder",
                          icon: <FolderInput className="h-3.5 w-3.5" />,
                          onClick: () => void handleMoveFolder(asset),
                        },
                        {
                          label: "Delete Asset",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          destructive: true,
                          dividerBefore: true,
                          onClick: () => void handleDelete(asset.id),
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
    </div>
  );
}
