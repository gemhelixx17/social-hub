import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { enqueuePostPublish } from "@/lib/queue/dispatcher";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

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

  for (const pc of post.postChannels) {
    if (pc.status === "failed") {
      await store.updatePostChannelState(pc.id, {
        status: "publishing",
        errorMessage: null,
      });
    }
  }
  await store.updatePost(auth.session.workspace.id, id, { status: "publishing" });
  await enqueuePostPublish(auth.session.workspace.id, id);

  const updated = await store.getPost(auth.session.workspace.id, id);
  return NextResponse.json({ post: updated });
}
