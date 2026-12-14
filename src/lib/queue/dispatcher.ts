import { processDueScheduledPosts, publishSinglePost } from "@/lib/publishing/engine";
import { enqueueBullMqPublish } from "@/lib/queue/bullmq";

const globalForWorker = globalThis as unknown as {
  __vsbInProcessPollerStarted?: boolean;
};

/**
 * Starts a 60-second in-process background timer for due scheduled/queued posts
 * as a fallback when Redis/BullMQ is temporarily unreachable.
 */
export function startInProcessSchedulerLoop(): void {
  if (globalForWorker.__vsbInProcessPollerStarted) return;
  globalForWorker.__vsbInProcessPollerStarted = true;

  const timer = setInterval(() => {
    void processDueScheduledPosts().catch((err) => {
      console.error("[InProcessWorker] Due post sweep error:", err);
    });
  }, 60_000);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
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
 * Dispatches a post for non-blocking background publishing via BullMQ + Redis.
 * Falls back to in-process async execution if Redis is temporarily unreachable.
 */
export async function enqueuePostPublish(workspaceId: string, postId: string): Promise<void> {
  if (process.env.REDIS_URL) {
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

  setTimeout(() => {
    void publishSinglePost(workspaceId, postId).catch((err) => {
      console.error("[InProcessWorker] Publish error:", err);
    });
  }, 25);
}
