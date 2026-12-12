import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { computeNextQueueSlot } from "@/lib/scheduling/slots";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const approvalSchema = z.object({
  action: z.enum(["submit", "approve", "reject"]),
  note: z.string().max(300).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const post = await store.getPost(auth.session.workspace.id, id);
  if (!post) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = approvalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid approval action" }, { status: 400 });
  }

  const { action, note } = parsed.data;

  if (action === "submit") {
    const updated = await store.updatePost(auth.session.workspace.id, id, {
      status: "pending_approval",
      approvalNote: note || `Submitted by ${auth.session.user.name}`,
    });
    return NextResponse.json({ post: updated });
  }

  if (action === "reject") {
    const updated = await store.updatePost(auth.session.workspace.id, id, {
      status: "rejected",
      approvalNote: note || "Changes requested by reviewer",
    });
    if (updated) {
      for (const pc of updated.postChannels) {
        await dispatchWorkspaceWebhook({
          workspaceId: auth.session.workspace.id,
          event: "post.rejected",
          data: {
            post_id: updated.id,
            channel_id: pc.channelId,
            platform: pc.channel?.platform || "unknown",
            status: "rejected",
            note: updated.approvalNote,
          },
        });
      }
    }
    return NextResponse.json({ post: updated });
  }

  // Approve -> schedule if scheduledAt is in the future, otherwise assign next queue slot
  const hasFutureDate =
    post.scheduledAt && new Date(post.scheduledAt).getTime() > Date.now() + 60_000;
  let targetTime = post.scheduledAt;
  let nextStatus: "scheduled" | "queued" = "scheduled";

  if (!hasFutureDate) {
    const [workspaceChannels, existingPosts] = await Promise.all([
      store.listChannels(auth.session.workspace.id),
      store.listPosts(auth.session.workspace.id),
    ]);
    const targetIds = new Set(post.postChannels.map((pc) => pc.channelId));
    const matched = workspaceChannels.filter((c) => targetIds.has(c.id));
    targetTime = computeNextQueueSlot({
      channels: matched,
      existingPosts,
      timeZone: auth.session.user.timezone || "UTC",
    });
    nextStatus = "queued";
  }

  const updated = await store.updatePost(auth.session.workspace.id, id, {
    status: nextStatus,
    scheduledAt: targetTime,
    approvalNote: note || `Approved by ${auth.session.user.name}`,
  });

  if (updated) {
    for (const pc of updated.postChannels) {
      await dispatchWorkspaceWebhook({
        workspaceId: auth.session.workspace.id,
        event: "post.approved",
        data: {
          post_id: updated.id,
          channel_id: pc.channelId,
          platform: pc.channel?.platform || "unknown",
          status: updated.status,
          scheduled_at: updated.scheduledAt,
        },
      });
    }
  }

  return NextResponse.json({ post: updated });
}
