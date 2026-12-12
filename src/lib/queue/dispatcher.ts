import { isMockMode } from "@/lib/utils";
import { processDueScheduledPosts, publishSinglePost } from "@/lib/publishing/engine";
import { enqueueBullMqPublish } from "@/lib/queue/bullmq";

const globalForWorker = globalThis as unknown as {
  __vsbMockPollerStarted?: boolean;
};

/**
 * Ensures an in-process background timer checks due scheduled/queued posts
 * every 60 seconds when running in MOCK_MODE (or without an external worker).
 */
export function ensureMockSchedulerLoop(): void {
  if (!isMockMode()) return;
  if (globalForWorker.__vsbMockPollerStarted) return;
  globalForWorker.__vsbMockPollerStarted = true;

  const timer = setInterval(() => {
    void processDueScheduledPosts().catch((err) => {
      console.error("[MockWorker] Due post sweep error:", err);
    });
  }, 60_000);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

/**
 * Dispatches a post for non-blocking background publishing.
 * Uses BullMQ + Redis when MOCK_MODE=false and REDIS_URL is configured;
 * uses non-blocking async execution in MOCK_MODE=true.
 */
export async function enqueuePostPublish(workspaceId: string, postId: string): Promise<void> {
  ensureMockSchedulerLoop();

  if (!isMockMode() && process.env.REDIS_URL) {
    await enqueueBullMqPublish(workspaceId, postId);
    return;
  }

  // Non-blocking async dispatch so HTTP/UI returns immediately while publishing executes in background
  setTimeout(() => {
    void publishSinglePost(workspaceId, postId).catch((err) => {
      console.error("[MockWorker] Publish error:", err);
    });
  }, 25);
}
