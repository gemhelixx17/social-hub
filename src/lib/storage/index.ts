import fs from "fs";
import path from "path";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getAppBaseUrl, isMockMode } from "@/lib/utils";

const IMAGE_MIMES = new Set(["image/jpeg", "image/pjpeg", "image/jfif", "image/png", "image/webp"]);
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
  const cleaned = base
    .replace(/\.+/g, ".")
    .replace(/^\.+/, "")
    .replace(/\.(jfif|jpe)$/i, ".jpg");
  return cleaned.slice(0, 100) || `upload_${Date.now()}`;
}

/**
 * Losslessly strips JPEG APP11 (0xFFEB, e.g. Gemini C2PA/JUMBF) metadata segments
 * without re-encoding pixels so strict social image ingestors don't reject or stall.
 */
export function stripJpegApp11Segments(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  let stripped = false;
  while (i < buf.length - 1 && buf[i] === 0xff) {
    const marker = buf[i + 1];
    if (marker === 0xda || marker === 0xd9) {
      parts.push(buf.subarray(i));
      break;
    }
    if (i + 3 >= buf.length) {
      parts.push(buf.subarray(i));
      break;
    }
    const len = buf.readUInt16BE(i + 2);
    const segEnd = i + 2 + len;
    if (segEnd > buf.length) {
      parts.push(buf.subarray(i));
      break;
    }
    if (marker === 0xeb) {
      stripped = true;
    } else {
      parts.push(buf.subarray(i, segEnd));
    }
    i = segEnd;
  }
  return stripped ? Buffer.concat(parts) : buf;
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

export interface S3StorageConfig {
  endpoint?: string;
  region: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  publicBaseUrl?: string;
}

export function resolveS3Config(): S3StorageConfig {
  const endpoint =
    process.env.S3_ENDPOINT || process.env.AWS_ENDPOINT_URL_S3 || undefined;
  const region = process.env.S3_REGION || process.env.AWS_REGION || "auto";
  const bucket =
    process.env.S3_BUCKET ||
    process.env.AWS_S3_BUCKET ||
    (process.env.AWS_ENDPOINT_URL_S3 ? "storage" : undefined);
  const accessKeyId =
    process.env.S3_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || undefined;
  const secretAccessKey =
    process.env.S3_SECRET_ACCESS_KEY ||
    process.env.AWS_SECRET_ACCESS_KEY ||
    undefined;
  const publicBaseUrl = process.env.S3_PUBLIC_BASE_URL || undefined;

  return {
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    publicBaseUrl,
  };
}

export function buildPublicS3Url(cfg: S3StorageConfig, key: string): string {
  if (cfg.publicBaseUrl) {
    return `${cfg.publicBaseUrl.replace(/\/$/, "")}/${key}`;
  }
  if (cfg.endpoint) {
    return `${cfg.endpoint.replace(/\/$/, "")}/${cfg.bucket}/${key}`;
  }
  return `https://${cfg.bucket}.s3.amazonaws.com/${key}`;
}

export async function saveUploadedMedia(params: {
  buffer: Buffer;
  safeFilename: string;
  mimeType: string;
  workspaceId: string;
}): Promise<string> {
  const normalizedMime = params.mimeType.toLowerCase();
  const bodyBuffer =
    normalizedMime.includes("jpeg") || normalizedMime.includes("jfif")
      ? stripJpegApp11Segments(params.buffer)
      : params.buffer;
  const uploadMime = normalizedMime.includes("jfif") ? "image/jpeg" : params.mimeType;
  const cfg = resolveS3Config();
  const hasS3 =
    !isMockMode() &&
    Boolean(cfg.bucket && cfg.accessKeyId && cfg.secretAccessKey);

  if (hasS3) {
    const client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      forcePathStyle: Boolean(cfg.endpoint),
      credentials: {
        accessKeyId: cfg.accessKeyId!,
        secretAccessKey: cfg.secretAccessKey!,
      },
    });
    const key = `workspaces/${params.workspaceId}/${params.safeFilename}`;
    await client.send(
      new PutObjectCommand({
        Bucket: cfg.bucket!,
        Key: key,
        Body: bodyBuffer,
        ContentType: uploadMime,
      })
    );
    return buildPublicS3Url(cfg, key);
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const dest = path.join(uploadDir, params.safeFilename);
  fs.writeFileSync(dest, bodyBuffer);
  return `${getAppBaseUrl()}/uploads/${params.safeFilename}`;
}
