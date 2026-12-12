import fs from "fs";
import path from "path";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getAppBaseUrl, isMockMode } from "@/lib/utils";

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/quicktime"]);

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024; // 500MB

export interface UploadValidationResult {
  valid: boolean;
  mediaType?: "image" | "video";
  safeFilename?: string;
  error?: string;
}

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_");
  const cleaned = base.replace(/\.+/g, ".").replace(/^\.+/, "");
  return cleaned.slice(0, 100) || `upload_${Date.now()}`;
}

export function validateUploadFile(
  filename: string,
  mimeType: string,
  sizeBytes: number
): UploadValidationResult {
  if (!filename || filename.includes("\0") || filename.includes("..")) {
    return { valid: false, error: "Unsafe filename detected." };
  }

  const normalizedMime = mimeType.toLowerCase();
  const isImage = IMAGE_MIMES.has(normalizedMime);
  const isVideo = VIDEO_MIMES.has(normalizedMime);

  if (!isImage && !isVideo) {
    return {
      valid: false,
      error: "Unsupported file type. Allowed: JPG, PNG, WebP, MP4, MOV.",
    };
  }

  if (isImage && sizeBytes > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      error: "Image exceeds maximum allowed size of 10MB.",
    };
  }

  if (isVideo && sizeBytes > MAX_VIDEO_BYTES) {
    return {
      valid: false,
      error: "Video exceeds maximum allowed size of 500MB.",
    };
  }

  const safeFilename = `${Date.now()}-${sanitizeFilename(filename)}`;
  return {
    valid: true,
    mediaType: isImage ? "image" : "video",
    safeFilename,
  };
}

export async function saveUploadedMedia(params: {
  buffer: Buffer;
  safeFilename: string;
  mimeType: string;
  workspaceId: string;
}): Promise<string> {
  const hasS3 =
    !isMockMode() &&
    process.env.S3_BUCKET &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY;

  if (hasS3) {
    const client = new S3Client({
      region: process.env.S3_REGION || "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID!,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
      },
    });
    const key = `workspaces/${params.workspaceId}/${params.safeFilename}`;
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET!,
        Key: key,
        Body: params.buffer,
        ContentType: params.mimeType,
      })
    );
    const base =
      process.env.S3_PUBLIC_BASE_URL ||
      `https://${process.env.S3_BUCKET}.s3.amazonaws.com`;
    return `${base.replace(/\/$/, "")}/${key}`;
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const dest = path.join(uploadDir, params.safeFilename);
  fs.writeFileSync(dest, params.buffer);
  return `${getAppBaseUrl()}/uploads/${params.safeFilename}`;
}
