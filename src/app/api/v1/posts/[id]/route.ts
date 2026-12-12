import { NextRequest } from "next/server";
import { authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";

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

  return auth.ctx.respondSuccess({ post });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "posts:delete");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const deleted = await store.deletePost(auth.ctx.workspaceId, id);
  if (!deleted) {
    return auth.ctx.respondError("NOT_FOUND", `Post "${id}" not found.`, 404);
  }

  return auth.ctx.respondSuccess({ deleted: true, id });
}
