import { NextRequest } from "next/server";
import {
  assertChannelAllowed,
  assertPlatformActionAllowed,
  authenticateV1Request,
} from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import { resolveEffectiveContentType } from "@/lib/platforms/constraints";
import { enqueuePostPublish } from "@/lib/queue/dispatcher";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "posts:create");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const existing = await store.getPost(auth.ctx.workspaceId, id);
  if (!existing) {
    return auth.ctx.respondError("NOT_FOUND", `Post "${id}" not found.`, 404);
  }

  for (const pc of existing.postChannels) {
    const forbiddenChannel = await assertChannelAllowed(auth.ctx, pc.channelId);
    if (forbiddenChannel) return forbiddenChannel;
    if (pc.channel) {
      const effectiveType = resolveEffectiveContentType(
        pc.channel.platform,
        existing.contentType,
        existing.platformOptions
      );
      const forbiddenAction = await assertPlatformActionAllowed(
        auth.ctx,
        pc.channel.platform,
        effectiveType
      );
      if (forbiddenAction) return forbiddenAction;
    }
  }

  await store.updatePost(auth.ctx.workspaceId, id, {
    status: "publishing",
    scheduledAt: new Date().toISOString(),
  });
  await enqueuePostPublish(auth.ctx.workspaceId, id);

  const post = await store.getPost(auth.ctx.workspaceId, id);
  return auth.ctx.respondSuccess({ post });
}
