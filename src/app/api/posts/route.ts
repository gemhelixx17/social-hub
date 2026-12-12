import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import type { PostStatus } from "@/lib/db/types";
import { resolveEffectiveContentType } from "@/lib/platforms/constraints";
import { enqueuePostPublish, ensureMockSchedulerLoop } from "@/lib/queue/dispatcher";
import { computeNextQueueSlot } from "@/lib/scheduling/slots";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import {
  contentTypeSchema,
  platformOptionsSchema,
} from "@/lib/validation/platform-options";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

const mediaSchema = z.object({
  url: z.string().min(1),
  type: z.enum(["image", "video"]),
  mimeType: z.string().optional(),
  filename: z.string().optional(),
  sizeBytes: z.number().optional(),
  durationSeconds: z.number().optional(),
});

const createPostSchema = z.object({
  caption: z.string().default(""),
  mediaUrls: z.array(mediaSchema).default([]),
  firstComment: z.string().nullable().optional(),
  contentType: contentTypeSchema.default("post"),
  platformOptions: platformOptionsSchema,
  title: z.string().nullable().optional(),
  mode: z.enum(["draft", "pending_approval", "publish_now", "schedule", "queue"]).default("draft"),
  scheduledAt: z.string().nullable().optional(),
  channels: z
    .array(
      z.object({
        channelId: z.string().min(1),
        perChannelCaption: z.string().nullable().optional(),
      })
    )
    .default([]),
});

export async function GET(request: NextRequest) {
  ensureMockSchedulerLoop();
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const statusParam = request.nextUrl.searchParams.get("status") as PostStatus | null;
  const channelId = request.nextUrl.searchParams.get("channelId") || undefined;
  const date = request.nextUrl.searchParams.get("date") || undefined;

  const posts = await store.listPosts(auth.session.workspace.id, {
    status: statusParam || undefined,
    channelId,
    date,
  });

  return NextResponse.json({ posts });
}

export async function POST(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (data.mode !== "draft" && data.channels.length === 0) {
    return NextResponse.json(
      { error: "Select at least 1 channel before scheduling or publishing." },
      { status: 400 }
    );
  }

  const workspaceChannels = await store.listChannels(auth.session.workspace.id);
  const validChannelIds = new Set(workspaceChannels.map((c) => c.id));
  const selectedChannels = data.channels.filter((c) => validChannelIds.has(c.channelId));
  if (selectedChannels.length !== data.channels.length) {
    return NextResponse.json(
      { error: "One or more selected channels do not belong to your workspace." },
      { status: 403 }
    );
  }

  let status: PostStatus = "draft";
  let scheduledAt: string | null = data.scheduledAt ?? null;

  if (data.mode === "pending_approval") {
    status = "pending_approval";
  } else if (data.mode === "publish_now") {
    status = "publishing";
    scheduledAt = new Date().toISOString();
  } else if (data.mode === "schedule") {
    if (!scheduledAt) {
      return NextResponse.json({ error: "scheduledAt is required for scheduled posts" }, { status: 400 });
    }
    status = "scheduled";
  } else if (data.mode === "queue") {
    const existingPosts = await store.listPosts(auth.session.workspace.id);
    const matchedChannels = workspaceChannels.filter((c) =>
      selectedChannels.some((sc) => sc.channelId === c.id)
    );
    scheduledAt = computeNextQueueSlot({
      channels: matchedChannels,
      existingPosts,
      timeZone: auth.session.user.timezone || "UTC",
    });
    status = "queued";
  }

  const created = await store.createPost({
    workspaceId: auth.session.workspace.id,
    createdBy: auth.session.user.id,
    caption: data.caption,
    mediaUrls: data.mediaUrls,
    firstComment: data.firstComment ?? null,
    contentType: data.contentType,
    platformOptions: data.platformOptions || {},
    title: data.platformOptions?.youtube?.title || data.title || null,
    status,
    scheduledAt,
    channels: selectedChannels,
  });

  if (data.mode === "pending_approval") {
    status = "pending_approval";
  } else if (data.mode === "publish_now") {
    await enqueuePostPublish(auth.session.workspace.id, created.id);
  } else if (status === "scheduled" || status === "queued") {
    for (const pc of created.postChannels) {
      const effectiveType = pc.channel
        ? resolveEffectiveContentType(
            pc.channel.platform,
            created.contentType,
            created.platformOptions
          )
        : created.contentType;
      await dispatchWorkspaceWebhook({
        workspaceId: auth.session.workspace.id,
        event: "post.scheduled",
        data: {
          post_id: created.id,
          channel_id: pc.channelId,
          platform: pc.channel?.platform || "unknown",
          content_type: effectiveType,
          status: created.status,
          scheduled_at: created.scheduledAt,
          url: null,
        },
      });
    }
  }

  return NextResponse.json({ post: created }, { status: 201 });
}
