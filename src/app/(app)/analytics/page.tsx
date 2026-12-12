import { BarChart3, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function AnalyticsPlaceholderPage() {
  const placeholderBars = [38, 62, 49, 78, 71, 92, 84];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
            <Badge variant="outline">Phase 2 · Coming Soon</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Cross-platform reach, impressions, engagement rates, and AI-recommended best posting times.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled>
          <TrendingUp className="h-4 w-4" />
          Sync Daily Metrics (Soon)
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        {["Followers", "Reach", "Impressions", "Engagement"].map((metric) => (
          <div key={metric} className="rounded-xl border bg-card p-5 opacity-80">
            <p className="text-xs font-medium text-muted-foreground">{metric}</p>
            <p className="mt-2 text-2xl font-bold text-muted-foreground">—</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Awaiting Phase 2 collector</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border bg-card p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Engagement Trend (Preview Skeleton)</h2>
            <p className="text-xs text-muted-foreground">
              Backed by <code className="font-mono">post_metrics</code> and{" "}
              <code className="font-mono">channel_metrics</code> tables in Prisma.
            </p>
          </div>
          <BarChart3 className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="mt-6 flex h-44 items-end gap-3 border-b pb-2">
          {placeholderBars.map((h, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-2">
              <div
                className="w-full rounded-t-md bg-primary/20"
                style={{ height: `${h}%` }}
              />
              <span className="text-[10px] text-muted-foreground">Day {i + 1}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
