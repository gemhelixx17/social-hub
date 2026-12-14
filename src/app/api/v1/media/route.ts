import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticateV1Request } from "@/lib/api/v1-auth";
import { store } from "@/lib/db/store";
import { saveUploadedMedia, validateUploadFile } from "@/lib/storage";

const registerMediaSchema = z.object({
  url: z.string().url("Valid media URL is required"),
  filename: z.string().min(1).max(120).optional(),
  mime_type: z.string().optional(),
  size_bytes: z.number().int().min(0).optional().default(0),
  folder: z.string().min(1).max(40).optional().default("default"),
});

export async function GET(request: NextRequest) {
  const auth = await authenticateV1Request(request, "media:read");
  if ("response" in auth) return auth.response;

  const folder = request.nextUrl.searchParams.get("folder") || undefined;
  const type = request.nextUrl.searchParams.get("type") || undefined;
  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";

  let assets = await store.listMediaAssets(auth.ctx.workspaceId);
  const folders = Array.from(
    new Set(["default", "campaigns", "studio", ...assets.map((a) => a.folder)])
  );

  if (folder && folder !== "all") {
    assets = assets.filter((a) => a.folder === folder);
  }
  if (type === "image" || type === "video") {
    assets = assets.filter((a) => a.mimeType.startsWith(`${type}/`));
  }
  if (q) {
    assets = assets.filter(
      (a) =>
        a.filename.toLowerCase().includes(q) || a.folder.toLowerCase().includes(q)
    );
  }

  return auth.ctx.respondSuccess({ assets, folders });
}

export async function POST(request: NextRequest) {
  const auth = await authenticateV1Request(request, "media:upload");
  if ("response" in auth) return auth.response;

  const contentTypeHeader = request.headers.get("content-type") || "";
  if (contentTypeHeader.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    const folder = String(formData.get("folder") || "default").slice(0, 40);

    if (!(file instanceof File)) {
      return auth.ctx.respondError(
        "MISSING_FILE",
        'Multipart upload requires a "file" field.',
        400
      );
    }

    const validation = validateUploadFile(file.name, file.type, file.size);
    if (!validation.valid || !validation.safeFilename) {
      return auth.ctx.respondError(
        "INVALID_FILE",
        validation.error || "Unsupported or invalid media file.",
        400
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const url = await saveUploadedMedia({
      buffer: Buffer.from(arrayBuffer),
      safeFilename: validation.safeFilename,
      mimeType: file.type,
      workspaceId: auth.ctx.workspaceId,
    });

    const workspace = await store.getWorkspaceById(auth.ctx.workspaceId);
    const asset = await store.addMediaAsset({
      workspaceId: auth.ctx.workspaceId,
      uploadedBy: workspace?.ownerId || auth.ctx.apiKey.id,
      filename: file.name,
      url,
      mimeType: file.type,
      sizeBytes: file.size,
      folder,
    });

    return auth.ctx.respondSuccess({ asset }, 201);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return auth.ctx.respondError(
      "INVALID_JSON",
      "Body must be valid JSON or multipart/form-data.",
      400
    );
  }

  const parsed = registerMediaSchema.safeParse(body);
  if (!parsed.success) {
    return auth.ctx.respondError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid media asset payload.",
      400
    );
  }

  const d = parsed.data;
  const filename = d.filename || d.url.split("/").pop() || "media-asset";
  const inferredMime =
    d.mime_type ||
    (/\.(mp4|mov|webm)(\?|$)/i.test(d.url) ? "video/mp4" : "image/jpeg");

  const workspace = await store.getWorkspaceById(auth.ctx.workspaceId);
  const asset = await store.addMediaAsset({
    workspaceId: auth.ctx.workspaceId,
    uploadedBy: workspace?.ownerId || auth.ctx.apiKey.id,
    filename,
    url: d.url,
    mimeType: inferredMime,
    sizeBytes: d.size_bytes,
    folder: d.folder,
  });

  return auth.ctx.respondSuccess({ asset }, 201);
}
