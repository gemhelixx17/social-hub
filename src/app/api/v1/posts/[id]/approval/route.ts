import { NextRequest } from "next/server";
import { z } from "zod";
import { assertChannelAllowed, authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import { computeNextQueueSlot } from "@/lib/scheduling/slots";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const approvalSchema = z.object({
  action: z.enum(["submit", "approve", "reject"]),
  note: z.string().max(300).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "approvals:manage");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const post = await store.getPost(auth.ctx.workspaceId, id);
  if (!post) {
    return auth.ctx.respondError("NOT_FOUND", `Post "${id}" not found.`, 404);
  }

  for (const pc of post.postChannels) {
    const forbidden = await assertChannelAllowed(auth.ctx, pc.channelId);
    if (forbidden) return forbidden;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return auth.ctx.respondError("INVALID_JSON", "Request body must be valid JSON.", 400);
  }

  const parsed = approvalSchema.safeParse(body);
  if (!parsed.success) {
    return auth.ctx.respondError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid approval action.",
      400
    );
  }

  const { action, note } = parsed.data;

  if (action === "submit") {
    const updated = await store.updatePost(auth.ctx.workspaceId, id, {
      status: "pending_approval",
      approvalNote: note || `Submitted via API key (${auth.ctx.apiKey.name})`,
    });
    if (updated) {
      for (const pc of updated.postChannels) {
        await dispatchWorkspaceWebhook({
          workspaceId: auth.ctx.workspaceId,
          event: "post.pending_approval",
          data: {
            post_id: updated.id,
            channel_id: pc.channelId,
            platform: pc.channel?.platform || "unknown",
            content_type: updated.contentType,
            status: "pending_approval",
            note: updated.approvalNote,
          },
        });
      }
    }
    return auth.ctx.respondSuccess({ post: updated });
  }

  if (action === "reject") {
    const updated = await store.updatePost(auth.ctx.workspaceId, id, {
      status: "rejected",
      approvalNote: note || "Changes requested via API",
    });
    if (updated) {
      for (const pc of updated.postChannels) {
        await dispatchWorkspaceWebhook({
          workspaceId: auth.ctx.workspaceId,
          event: "post.rejected",
          data: {
            post_id: updated.id,
            channel_id: pc.channelId,
            platform: pc.channel?.platform || "unknown",
            content_type: updated.contentType,
            status: "rejected",
            note: updated.approvalNote,
          },
        });
      }
    }
    return auth.ctx.respondSuccess({ post: updated });
  }

  const hasFutureDate =
    post.scheduledAt && new Date(post.scheduledAt).getTime() > Date.now() + 60_000;
  let targetTime = post.scheduledAt;
  let nextStatus: "scheduled" | "queued" = "scheduled";

  if (!hasFutureDate) {
    const [workspace, workspaceChannels, existingPosts] = await Promise.all([
      store.getWorkspaceById(auth.ctx.workspaceId),
      store.listChannels(auth.ctx.workspaceId),
      store.listPosts(auth.ctx.workspaceId),
    ]);
    const owner = workspace ? await store.findUserById(workspace.ownerId) : null;
    const targetIds = new Set(post.postChannels.map((pc) => pc.channelId));
    const matched = workspaceChannels.filter((c) => targetIds.has(c.id));
    targetTime = computeNextQueueSlot({
      channels: matched,
      existingPosts,
      timeZone: owner?.timezone || "UTC",
    });
    nextStatus = "queued";
  }

  const updated = await store.updatePost(auth.ctx.workspaceId, id, {
    status: nextStatus,
    scheduledAt: targetTime,
    approvalNote: note || `Approved via API key (${auth.ctx.apiKey.name})`,
  });

  if (updated) {
    for (const pc of updated.postChannels) {
      await dispatchWorkspaceWebhook({
        workspaceId: auth.ctx.workspaceId,
        event: "post.approved",
        data: {
          post_id: updated.id,
          channel_id: pc.channelId,
          platform: pc.channel?.platform || "unknown",
          content_type: updated.contentType,
          status: updated.status,
          scheduled_at: updated.scheduledAt,
        },
      });
    }
  }

  return auth.ctx.respondSuccess({ post: updated });
}
