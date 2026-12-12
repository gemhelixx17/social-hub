import { NextRequest } from "next/server";
import { authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateV1Request(request, "media:delete");
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const ok = await store.deleteMediaAsset(auth.ctx.workspaceId, id);
  if (!ok) {
    return auth.ctx.respondError("NOT_FOUND", `Media asset "${id}" not found.`, 404);
  }

  return auth.ctx.respondSuccess({ deleted: true, id });
}
