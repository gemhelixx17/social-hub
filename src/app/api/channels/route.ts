import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";

import { sanitizeChannelForClient } from "@/lib/channels/sanitize";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const channels = await store.listChannels(auth.session.workspace.id);
  return NextResponse.json(
    {
      channels: channels.map(sanitizeChannelForClient),
    },
    {
      headers: {
        "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
      },
    }
  );
}
