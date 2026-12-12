import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const folder = request.nextUrl.searchParams.get("folder") || undefined;
  const type = request.nextUrl.searchParams.get("type") || undefined;
  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";

  let assets = await store.listMediaAssets(auth.session.workspace.id);
  const folders = Array.from(new Set(["default", "campaigns", "studio", ...assets.map((a) => a.folder)]));

  if (folder && folder !== "all") {
    assets = assets.filter((a) => a.folder === folder);
  }
  if (type === "image" || type === "video") {
    assets = assets.filter((a) => a.mimeType.startsWith(`${type}/`));
  }
  if (q) {
    assets = assets.filter(
      (a) => a.filename.toLowerCase().includes(q) || a.folder.toLowerCase().includes(q)
    );
  }

  return NextResponse.json({ assets, folders });
}
