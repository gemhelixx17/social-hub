import { NextRequest } from "next/server";
import { authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";

export async function POST(request: NextRequest) {
  const auth = await authenticateV1Request(request, "analytics:sync");
  if ("response" in auth) return auth.response;

  const result = await store.syncWorkspaceMetrics(auth.ctx.workspaceId);
  return auth.ctx.respondSuccess({ synced: true, ...result });
}
