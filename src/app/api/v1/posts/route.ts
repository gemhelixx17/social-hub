import { NextRequest } from "next/server";
import { z } from "zod";
import {
  assertChannelAllowed,
  assertPlatformActionAllowed,
  authenticateV1Request,
} from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import type { MediaItem, PostStatus } from "@/lib/db/types";
import { resolveEffectiveContentType } from "@/lib/platforms/constraints";
import { enqueuePostPublish } from "@/lib/queue/dispatcher";
import { computeNextQueueSlot } from "@/lib/scheduling/slots";
import {
  contentTypeSchema,
  platformOptionsSchema,
} from "@/lib/validation/platform-options";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const mediaUrlEntrySchema = z.union([
  z.string().url(),
  z.object({
    url: z.string().url(),
    type: z.enum(["image", "video"]).optional(),
  }),
]);

const createV1PostSchema = z.object({
  channels: z.array(z.string().min(1)).min(1, "At least one channel_id is required"),
  caption: z.string().default(""),
  media_urls: z.array(mediaUrlEntrySchema).default([]),
  scheduled_at: z.string().nullable().optional(),
  publish_now: z.boolean().optional().default(false),
  queue: z.boolean().optional().default(false),
  first_comment: z.string().nullable().optional(),
  content_type: contentTypeSchema.optional().default("post"),
  title: z.string().nullable().optional(),
  platform_options: platformOptionsSchema,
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

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "posts:read");
  if ("response" in auth) return auth.response;

  const status = request.nextUrl.searchParams.get("status") as PostStatus | null;
  const channelId =
    request.nextUrl.searchParams.get("channel") ||
    request.nextUrl.searchParams.get("channel_id") ||
    undefined;
  const date = request.nextUrl.searchParams.get("date") || undefined;

  if (channelId) {
    const forbidden = await assertChannelAllowed(auth.ctx, channelId);
    if (forbidden) return forbidden;
  }

  let posts = await store.listPosts(auth.ctx.workspaceId, {
    status: status || undefined,
    channelId,
    date,
  });

  const allowedIds = auth.ctx.apiKey.allowedChannelIds || [];
  if (allowedIds.length > 0) {
    posts = posts.filter((p) =>
      p.postChannels.some((pc) => allowedIds.includes(pc.channelId))
    );
  }

  return auth.ctx.respondSuccess({ posts });
}

export async function POST(request: NextRequest) {
  const auth = await authenticateV1Request(request, "posts:create");
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return auth.ctx.respondError("INVALID_JSON", "Request body must be valid JSON.", 400);
  }

  const parsed = createV1PostSchema.safeParse(body);
  if (!parsed.success) {
    return auth.ctx.respondError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid post payload",
      400
    );
  }

  const data = parsed.data;
  const workspaceChannels = await store.listChannels(auth.ctx.workspaceId);
  const channelMap = new Map(workspaceChannels.map((c) => [c.id, c]));
  const invalidChannel = data.channels.find((id) => !channelMap.has(id));
  if (invalidChannel) {
    return auth.ctx.respondError(
      "CHANNEL_NOT_FOUND",
      `Channel "${invalidChannel}" does not belong to this workspace.`,
      404
    );
  }

  for (const chId of data.channels) {
    const ch = channelMap.get(chId)!;
    const forbiddenChannel = await assertChannelAllowed(auth.ctx, ch.id);
    if (forbiddenChannel) return forbiddenChannel;

    const effectiveType = resolveEffectiveContentType(
      ch.platform,
      data.content_type,
      data.platform_options
    );
    const forbiddenAction = await assertPlatformActionAllowed(
      auth.ctx,
      ch.platform,
      effectiveType
    );
    if (forbiddenAction) return forbiddenAction;
  }

  const workspace = await store.getWorkspaceById(auth.ctx.workspaceId);
  const owner = workspace ? await store.findUserById(workspace.ownerId) : null;
  const createdBy = owner?.id || workspace?.ownerId || "api_v1";

  let status: PostStatus = "draft";
  let scheduledAt: string | null = data.scheduled_at ?? null;

  if (data.publish_now) {
    status = "publishing";
    scheduledAt = new Date().toISOString();
  } else if (data.scheduled_at) {
    const dt = new Date(data.scheduled_at);
    if (Number.isNaN(dt.getTime())) {
      return auth.ctx.respondError("INVALID_DATE", "scheduled_at must be a valid ISO8601 date.", 400);
    }
    scheduledAt = dt.toISOString();
    status = "scheduled";
  } else if (data.queue) {
    const existingPosts = await store.listPosts(auth.ctx.workspaceId);
    const matchedChannels = workspaceChannels.filter((c) => data.channels.includes(c.id));
    scheduledAt = computeNextQueueSlot({
      channels: matchedChannels,
      existingPosts,
      timeZone: owner?.timezone || "UTC",
    });
    status = "queued";
  }

  const created = await store.createPost({
    workspaceId: auth.ctx.workspaceId,
    createdBy,
    caption: data.caption,
    mediaUrls: normalizeMediaItems(data.media_urls),
    firstComment: data.first_comment ?? null,
    contentType: data.content_type,
    platformOptions: data.platform_options || {},
    title: data.platform_options?.youtube?.title || data.title || null,
    status,
    scheduledAt,
    channels: data.channels.map((channelId) => ({
      channelId,
      perChannelCaption: data.per_channel?.[channelId]?.caption ?? null,
    })),
  });

  if (data.publish_now) {
    await enqueuePostPublish(auth.ctx.workspaceId, created.id);
  } else if (status === "scheduled" || status === "queued") {
    for (const pc of created.postChannels) {
      const chPlatform = pc.channel?.platform || "unknown";
      const effectiveType = pc.channel
        ? resolveEffectiveContentType(
            pc.channel.platform,
            created.contentType,
            created.platformOptions
          )
        : created.contentType;
      await dispatchWorkspaceWebhook({
        workspaceId: auth.ctx.workspaceId,
        event: "post.scheduled",
        data: {
          post_id: created.id,
          channel_id: pc.channelId,
          platform: chPlatform,
          content_type: effectiveType,
          status: created.status,
          scheduled_at: created.scheduledAt,
          url: null,
        },
      });
    }
  }

  return auth.ctx.respondSuccess({ post: created }, 201);
}
