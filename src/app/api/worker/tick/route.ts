import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { processDueScheduledPosts } from "@/lib/publishing/engine";
import { ensureMockSchedulerLoop } from "@/lib/queue/dispatcher";

export async function POST(request: NextRequest) {
  const cronSecret = request.headers.get("x-cron-secret");
  const validCron =
    process.env.CRON_SECRET && cronSecret === process.env.CRON_SECRET;

  if (!validCron) {
    const auth = await requireApiAuth(request);
    if ("errorResponse" in auth) return auth.errorResponse;
  }

  ensureMockSchedulerLoop();
  const result = await processDueScheduledPosts();
  return NextResponse.json({ ok: true, ...result });
}
