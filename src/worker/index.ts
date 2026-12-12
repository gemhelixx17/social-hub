import { Worker } from "bullmq";
import { processDueScheduledPosts, publishSinglePost } from "@/lib/publishing/engine";
import { getBullMqConnection, getPublishQueue, QUEUE_NAME } from "@/lib/queue/bullmq";

async function startWorker() {
  const connection = getBullMqConnection();
  const queue = getPublishQueue();

  // Register repeatable 1-minute job to sweep due scheduled/queued posts
  await queue.add(
    "check-due-posts",
    {},
    {
      repeat: { every: 60_000 },
      jobId: "check-due-posts-every-1m",
    }
  );

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      if (job.name === "check-due-posts") {
        const result = await processDueScheduledPosts();
        if (result.checked > 0) {
          console.log(`[Worker] Processed ${result.checked} due post(s)`);
        }
        return result;
      }

      if (job.name === "publish-post") {
        const { workspaceId, postId } = job.data as {
          workspaceId: string;
          postId: string;
        };
        await publishSinglePost(workspaceId, postId);
        return { workspaceId, postId };
      }

      return null;
    },
    { connection, concurrency: 5 }
  );

  worker.on("completed", (job) => {
    console.log(`[Worker] Job ${job.id} (${job.name}) completed`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[Worker] Job ${job?.id} (${job?.name}) failed:`, err.message);
  });

  console.log(`[Worker] Listening on queue "${QUEUE_NAME}" (1-minute due check active)`);
}

startWorker().catch((err) => {
  console.error("[Worker] Fatal startup error:", err);
  process.exit(1);
});
