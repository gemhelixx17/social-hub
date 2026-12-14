import { isMockMode } from "@/lib/utils";
import { processDueScheduledPosts, publishSinglePost } from "@/lib/publishing/engine";
import { enqueueBullMqPublish } from "@/lib/queue/bullmq";

const globalForWorker = globalThis as unknown as {
  __vsbMockPollerStarted?: boolean;
};

/**
 * Starts a 60-second in-process background timer for due scheduled/queued posts.
 */
export function startInProcessSchedulerLoop(): void {
  if (globalForWorker.__vsbMockPollerStarted) return;
  globalForWorker.__vsbMockPollerStarted = true;

  const timer = setInterval(() => {
    void processDueScheduledPosts().catch((err) => {
      console.error("[InProcessWorker] Due post sweep error:", err);
    });
  }, 60_000);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

/**
 * Ensures an in-process background timer checks due scheduled/queued posts
 * every 60 seconds when running in MOCK_MODE.
 */
export function ensureMockSchedulerLoop(): void {
  if (!isMockMode()) return;
  startInProcessSchedulerLoop();
}

function enqueueWithTimeout(workspaceId: string, postId: string, timeoutMs = 12000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Redis enqueue timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    enqueueBullMqPublish(workspaceId, postId)
      .then(() => {
        clearTimeout(timer);
        resolve();
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Dispatches a post for non-blocking background publishing.
 * Uses BullMQ + Redis when MOCK_MODE=false and REDIS_URL is reachable;
 * falls back automatically to in-process async execution if Redis is unreachable or MOCK_MODE=true.
 */
export async function enqueuePostPublish(workspaceId: string, postId: string): Promise<void> {
  ensureMockSchedulerLoop();

  if (!isMockMode() && process.env.REDIS_URL) {
    try {
      await enqueueWithTimeout(workspaceId, postId, 12000);
      return;
    } catch (err) {
      console.warn(
        "[Queue] Redis unreachable, falling back to in-process async publisher:",
        err instanceof Error ? err.message : String(err)
      );
      startInProcessSchedulerLoop();
    }
  }

  // Non-blocking async dispatch so HTTP/UI returns immediately while publishing executes in background
  setTimeout(() => {
    void publishSinglePost(workspaceId, postId).catch((err) => {
      console.error("[InProcessWorker] Publish error:", err);
    });
  }, 25);
}
