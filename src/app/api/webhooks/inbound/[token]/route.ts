import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { store } from "@/lib/db/store";
import type { MediaItem, PlatformOptionsMap, PostStatus } from "@/lib/db/types";
import { resolveEffectiveContentType } from "@/lib/platforms/constraints";
import { enqueuePostPublish } from "@/lib/queue/dispatcher";
import { computeNextQueueSlot } from "@/lib/scheduling/slots";
import {
  contentTypeSchema,
  platformOptionsSchema,
} from "@/lib/validation/platform-options";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const inboundPayloadSchema = z.object({
  caption: z.string().min(1, "caption is required"),
  media_urls: z.array(z.string().url()).optional().default([]),
  channels: z.array(z.string().min(1)).optional(),
  first_comment: z.string().nullable().optional(),
  content_type: contentTypeSchema.optional(),
  title: z.string().max(100).nullable().optional(),
  platform_options: platformOptionsSchema,
  thread_items: z
    .array(
      z.object({
        text: z.string().max(500),
        media_urls: z.array(z.string().url()).optional(),
      })
    )
    .optional(),
  mode: z.enum(["publish_now", "queue", "draft"]).optional(),
  scheduled_at: z.string().nullable().optional(),
});

function mergePlatformOptions(
  preset: PlatformOptionsMap | undefined,
  incoming: PlatformOptionsMap | undefined,
  title: string | null | undefined,
  threadItems: Array<{ text: string; media_urls?: string[] }> | undefined
): PlatformOptionsMap {
  const base: PlatformOptionsMap = { ...(preset || {}) };
  const inc: PlatformOptionsMap = incoming || {};
  const merged: PlatformOptionsMap = {
    ...(base.instagram || inc.instagram
      ? { instagram: { ...base.instagram, ...inc.instagram } }
      : {}),
    ...(base.facebook || inc.facebook
      ? { facebook: { ...base.facebook, ...inc.facebook } }
      : {}),
    ...(base.threads || inc.threads || threadItems
      ? {
          threads: {
            ...base.threads,
            ...inc.threads,
            ...(threadItems ? { thread_items: threadItems } : {}),
          },
        }
      : {}),
    ...(base.youtube || inc.youtube || title
      ? {
          youtube: {
            ...base.youtube,
            ...inc.youtube,
            ...(title && !inc.youtube?.title ? { title } : {}),
          },
        }
      : {}),
    ...(base.tiktok || inc.tiktok
      ? { tiktok: { ...base.tiktok, ...inc.tiktok } }
      : {}),
  };
  return merged;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const trigger = await store.findInboundWebhookByToken(token);
  if (!trigger || !trigger.isActive) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_TRIGGER", message: "Inbound webhook not found or paused." } },
      { status: 404 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Body must be valid JSON." } },
      { status: 400 }
    );
  }

  const parsed = inboundPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message || "Invalid payload",
        },
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const workspaceChannels = await store.listChannels(trigger.workspaceId);
  const validSet = new Set(workspaceChannels.map((c) => c.id));
  const requestedChannels =
    data.channels && data.channels.length > 0 ? data.channels : trigger.defaultChannelIds;
  const targetChannelIds = requestedChannels.filter((id) => validSet.has(id));

  if (targetChannelIds.length === 0) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "NO_CHANNELS",
          message: "No valid workspace channels provided or configured on trigger.",
        },
      },
      { status: 400 }
    );
  }

  const workspace = await store.getWorkspaceById(trigger.workspaceId);
  const owner = workspace ? await store.findUserById(workspace.ownerId) : null;
  const mode = data.mode ?? trigger.defaultMode;

  let status: PostStatus = "draft";
  let scheduledAt: string | null = data.scheduled_at ?? null;

  if (mode === "publish_now") {
    status = "publishing";
    scheduledAt = new Date().toISOString();
  } else if (data.scheduled_at) {
    status = "scheduled";
  } else if (mode === "queue") {
    const existingPosts = await store.listPosts(trigger.workspaceId);
    const matched = workspaceChannels.filter((c) => targetChannelIds.includes(c.id));
    scheduledAt = computeNextQueueSlot({
      channels: matched,
      existingPosts,
      timeZone: owner?.timezone || "UTC",
    });
    status = "queued";
  }

  const mediaItems: MediaItem[] = data.media_urls.map((url) => ({
    url,
    type: /\.(mp4|mov|webm)(\?|$)/i.test(url) ? "video" : "image",
    filename: url.split("/").pop() || "inbound-media",
  }));

  const effectiveContentType = data.content_type ?? trigger.defaultContentType ?? "post";
  const mergedOptions = mergePlatformOptions(
    trigger.presetPlatformOptions,
    data.platform_options,
    data.title,
    data.thread_items
  );

  const post = await store.createPost({
    workspaceId: trigger.workspaceId,
    createdBy: owner?.id || workspace?.ownerId || "inbound_webhook",
    caption: data.caption,
    mediaUrls: mediaItems,
    firstComment: data.first_comment ?? null,
    contentType: effectiveContentType,
    platformOptions: mergedOptions,
    title: mergedOptions.youtube?.title || data.title || null,
    status,
    scheduledAt,
    channels: targetChannelIds.map((channelId) => ({ channelId })),
  });

  await store.recordInboundTrigger(trigger.id);

  if (mode === "publish_now") {
    await enqueuePostPublish(trigger.workspaceId, post.id);
  } else if (status === "scheduled" || status === "queued") {
    for (const pc of post.postChannels) {
      const resolvedType = pc.channel
        ? resolveEffectiveContentType(
            pc.channel.platform,
            post.contentType,
            post.platformOptions
          )
        : post.contentType;
      await dispatchWorkspaceWebhook({
        workspaceId: trigger.workspaceId,
        event: "post.scheduled",
        data: {
          post_id: post.id,
          channel_id: pc.channelId,
          platform: pc.channel?.platform || "unknown",
          content_type: resolvedType,
          status: post.status,
          scheduled_at: post.scheduledAt,
        },
      });
    }
  }

  return NextResponse.json(
    { success: true, data: { post_id: post.id, status: post.status, scheduled_at: post.scheduledAt } },
    { status: 201 }
  );
}
