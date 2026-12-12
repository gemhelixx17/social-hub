import { FolderOpen, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function MediaLibraryPlaceholderPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">Media Library</h1>
            <Badge variant="outline">Phase 2 · Coming Soon</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Centralized asset folders, reusable videos/images, and S3/R2 storage management.
          </p>
        </div>
        <Button size="sm" disabled>
          <Upload className="h-4 w-4" />
          New Folder (Soon)
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-12 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
          <FolderOpen className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-base font-semibold">Reusable Asset Library Coming Soon</h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
          Files uploaded in the Post Composer are already tracked in the{" "}
          <code className="font-mono">media_assets</code> table so folder browsing and reuse can be enabled without migrations.
        </p>
      </div>
    </div>
  );
}
