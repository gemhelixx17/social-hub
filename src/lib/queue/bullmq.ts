import { Queue } from "bullmq";

const QUEUE_NAME = "vibe-publish-queue";

const globalForBull = globalThis as unknown as {
  __vsbBullQueue?: Queue;
};

export function getBullMqConnection() {
  const url = new URL(process.env.REDIS_URL || "redis://localhost:6379");
  const dbPath = url.pathname && url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0;
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: Number.isFinite(dbPath) ? dbPath : 0,
    ...(url.protocol === "rediss:" ? { tls: {} } : {}),
    connectTimeout: 4000,
    maxRetriesPerRequest: null,
  };
}

export function getPublishQueue(): Queue {
  if (!globalForBull.__vsbBullQueue) {
    globalForBull.__vsbBullQueue = new Queue(QUEUE_NAME, {
      connection: getBullMqConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }
  return globalForBull.__vsbBullQueue;
}

export async function enqueueBullMqPublish(workspaceId: string, postId: string): Promise<void> {
  const queue = getPublishQueue();
  await queue.add("publish-post", { workspaceId, postId });
}

export { QUEUE_NAME };
