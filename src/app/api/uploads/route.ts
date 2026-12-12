import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { saveUploadedMedia, validateUploadFile } from "@/lib/storage";

export async function POST(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }

  const files = formData.getAll("file").filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const uploaded = [];
  for (const file of files) {
    const check = validateUploadFile(file.name, file.type, file.size);
    if (!check.valid || !check.safeFilename || !check.mediaType) {
      return NextResponse.json({ error: check.error || "Invalid upload" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const url = await saveUploadedMedia({
      buffer,
      safeFilename: check.safeFilename,
      mimeType: file.type,
      workspaceId: auth.session.workspace.id,
    });

    await store.addMediaAsset({
      workspaceId: auth.session.workspace.id,
      uploadedBy: auth.session.user.id,
      filename: check.safeFilename,
      url,
      mimeType: file.type,
      sizeBytes: file.size,
      folder: "default",
    });

    uploaded.push({
      url,
      type: check.mediaType,
      mimeType: file.type,
      filename: file.name,
      sizeBytes: file.size,
    });
  }

  return NextResponse.json({ files: uploaded }, { status: 201 });
}
