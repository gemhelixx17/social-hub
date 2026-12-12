import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import {
  contentTypeSchema,
  platformOptionsSchema,
} from "@/lib/validation/platform-options";

const updatePostSchema = z.object({
  caption: z.string().optional(),
  mediaUrls: z
    .array(
      z.object({
        url: z.string().min(1),
        type: z.enum(["image", "video"]),
        mimeType: z.string().optional(),
        filename: z.string().optional(),
        sizeBytes: z.number().optional(),
        durationSeconds: z.number().optional(),
      })
    )
    .optional(),
  firstComment: z.string().nullable().optional(),
  contentType: contentTypeSchema.optional(),
  platformOptions: platformOptionsSchema,
  title: z.string().nullable().optional(),
  status: z.enum(["draft", "scheduled", "queued"]).optional(),
  scheduledAt: z.string().nullable().optional(),
  channels: z
    .array(
      z.object({
        channelId: z.string().min(1),
        perChannelCaption: z.string().nullable().optional(),
      })
    )
    .optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const post = await store.getPost(auth.session.workspace.id, id);
  if (!post) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }
  return NextResponse.json({ post });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = updatePostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload" },
      { status: 400 }
    );
  }

  const updated = await store.updatePost(auth.session.workspace.id, id, parsed.data);
  if (!updated) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }
  return NextResponse.json({ post: updated });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const deleted = await store.deletePost(auth.session.workspace.id, id);
  if (!deleted) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
