import { NextRequest } from "next/server";
import { z } from "zod";
import {
  assertChannelAllowed,
  assertPlatformActionAllowed,
  authenticateV1Request,
} from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import type { MediaItem } from "@/lib/db/types";
import { resolveEffectiveContentType } from "@/lib/platforms/constraints";
import {
  contentTypeSchema,
  platformOptionsSchema,
} from "@/lib/validation/platform-options";

const mediaUrlEntrySchema = z.union([
  z.string().url(),
  z.object({
    url: z.string().url(),
    type: z.enum(["image", "video"]).optional(),
  }),
]);

const patchV1PostSchema = z.object({
  caption: z.string().optional(),
  media_urls: z.array(mediaUrlEntrySchema).optional(),
  first_comment: z.string().nullable().optional(),
  content_type: contentTypeSchema.optional(),
  title: z.string().nullable().optional(),
  platform_options: platformOptionsSchema,
  scheduled_at: z.string().nullable().optional(),
  status: z.enum(["draft", "scheduled", "queued"]).optional(),
  channels: z.array(z.string().min(1)).min(1).optional(),
  per_channel: z
    .record(
      z.string(),
      z.object({
        caption: z.string().optional(),
      })
    )
    .optional(),
});

function normalizeMediaItems(entries: Array<z.infer<typeof mediaUrlEntrySchema>>): MediaItem[] {
  return entries.map((entry) => {
    const url = typeof entry === "string" ? entry : entry.url;
    const explicitType = typeof entry === "string" ? undefined : entry.type;
    const isVideo = explicitType === "video" || /\.(mp4|mov|webm)(\?|$)/i.test(url);
    return {
      url,
      type: isVideo ? "video" : "image",
      filename: url.split("/").pop() || "media",
    };
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "posts:read");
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

  return auth.ctx.respondSuccess({ post });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "posts:update");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const existing = await store.getPost(auth.ctx.workspaceId, id);
  if (!existing) {
    return auth.ctx.respondError("NOT_FOUND", `Post "${id}" not found.`, 404);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return auth.ctx.respondError("INVALID_JSON", "Request body must be valid JSON.", 400);
  }

  const parsed = patchV1PostSchema.safeParse(body);
  if (!parsed.success) {
    return auth.ctx.respondError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid update payload.",
      400
    );
  }

  const data = parsed.data;
  const workspaceChannels = await store.listChannels(auth.ctx.workspaceId);
  const channelMap = new Map(workspaceChannels.map((c) => [c.id, c]));

  const targetChannelIds =
    data.channels || existing.postChannels.map((pc) => pc.channelId);
  const mergedOptions = data.platform_options
    ? { ...existing.platformOptions, ...data.platform_options }
    : existing.platformOptions;
  const targetContentType = data.content_type || existing.contentType;

  for (const chId of targetChannelIds) {
    const ch = channelMap.get(chId);
    if (!ch) {
      return auth.ctx.respondError(
        "CHANNEL_NOT_FOUND",
        `Channel "${chId}" does not belong to this workspace.`,
        404
      );
    }
    const forbiddenChannel = await assertChannelAllowed(auth.ctx, ch.id);
    if (forbiddenChannel) return forbiddenChannel;

    const effectiveType = resolveEffectiveContentType(
      ch.platform,
      targetContentType,
      mergedOptions
    );
    const forbiddenAction = await assertPlatformActionAllowed(
      auth.ctx,
      ch.platform,
      effectiveType
    );
    if (forbiddenAction) return forbiddenAction;
  }

  let scheduledAt = data.scheduled_at;
  if (scheduledAt) {
    const dt = new Date(scheduledAt);
    if (Number.isNaN(dt.getTime())) {
      return auth.ctx.respondError("INVALID_DATE", "scheduled_at must be valid ISO8601.", 400);
    }
    scheduledAt = dt.toISOString();
  }

  const updated = await store.updatePost(auth.ctx.workspaceId, id, {
    ...(data.caption !== undefined ? { caption: data.caption } : {}),
    ...(data.media_urls !== undefined
      ? { mediaUrls: normalizeMediaItems(data.media_urls) }
      : {}),
    ...(data.first_comment !== undefined ? { firstComment: data.first_comment } : {}),
    ...(data.content_type !== undefined ? { contentType: data.content_type } : {}),
    ...(data.platform_options !== undefined ? { platformOptions: mergedOptions } : {}),
    ...(data.title !== undefined ? { title: data.title } : {}),
    ...(data.status !== undefined ? { status: data.status } : {}),
    ...(scheduledAt !== undefined ? { scheduledAt } : {}),
    ...(data.channels !== undefined
      ? {
          channels: data.channels.map((channelId) => ({
            channelId,
            perChannelCaption: data.per_channel?.[channelId]?.caption ?? null,
          })),
        }
      : {}),
  });

  return auth.ctx.respondSuccess({ post: updated });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "posts:delete");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const existing = await store.getPost(auth.ctx.workspaceId, id);
  if (!existing) {
    return auth.ctx.respondError("NOT_FOUND", `Post "${id}" not found.`, 404);
  }
  for (const pc of existing.postChannels) {
    const forbidden = await assertChannelAllowed(auth.ctx, pc.channelId);
    if (forbidden) return forbidden;
  }

  const deleted = await store.deletePost(auth.ctx.workspaceId, id);
  if (!deleted) {
    return auth.ctx.respondError("NOT_FOUND", `Post "${id}" not found.`, 404);
  }

  return auth.ctx.respondSuccess({ deleted: true, id });
}
