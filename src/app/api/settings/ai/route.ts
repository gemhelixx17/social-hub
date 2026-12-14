import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { generateAiCaptions, getPublicAiSettings } from "@/lib/ai/provider";
import { store } from "@/lib/db/store";
import { encryptSecret } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const updateAiSchema = z.object({
  provider: z.enum(["gemini", "openai_compatible"]),
  geminiApiKey: z.string().max(400).optional(),
  geminiModel: z.string().min(1).max(120).optional(),
  clearGeminiKey: z.boolean().optional(),
  openaiBaseUrl: z.string().url("Valid OpenAI-compatible Base URL is required").or(z.literal("")).optional(),
  openaiApiKey: z.string().max(400).optional(),
  openaiModel: z.string().min(1).max(160).optional(),
  clearOpenaiKey: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const settings = await getPublicAiSettings(auth.session.workspace.id);
  return NextResponse.json({ ai: settings });
}

export async function PATCH(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = updateAiSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid AI configuration" },
      { status: 400 }
    );
  }

  const existing = await store.getWorkspaceAiConfig(auth.session.workspace.id);
  const d = parsed.data;

  const nextConfig = {
    provider: d.provider,
    geminiModel: d.geminiModel?.trim() || existing.geminiModel || "gemini-2.5-flash",
    geminiApiKeyEncrypted: d.clearGeminiKey
      ? null
      : d.geminiApiKey?.trim()
        ? encryptSecret(d.geminiApiKey.trim())
        : existing.geminiApiKeyEncrypted ?? null,
    openaiBaseUrl:
      d.openaiBaseUrl !== undefined
        ? d.openaiBaseUrl.trim() || null
        : existing.openaiBaseUrl ?? null,
    openaiModel: d.openaiModel?.trim() || existing.openaiModel || "gpt-4o-mini",
    openaiApiKeyEncrypted: d.clearOpenaiKey
      ? null
      : d.openaiApiKey?.trim()
        ? encryptSecret(d.openaiApiKey.trim())
        : existing.openaiApiKeyEncrypted ?? null,
  };

  await store.updateWorkspaceAiConfig(auth.session.workspace.id, nextConfig);
  const settings = await getPublicAiSettings(auth.session.workspace.id);
  return NextResponse.json({ ai: settings });
}

export async function POST(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    // Allow empty POST body to test saved config
  }

  try {
    const result = await generateAiCaptions({
      workspaceId: auth.session.workspace.id,
      topic: "Tips membuat konten media sosial yang konsisten untuk bisnis lokal",
      tone: "casual",
      includeHashtags: true,
      platforms: ["facebook", "instagram"],
      overrideConfig: {
        provider:
          body.provider === "gemini" || body.provider === "openai_compatible"
            ? body.provider
            : undefined,
        geminiApiKey:
          typeof body.geminiApiKey === "string" && body.geminiApiKey.trim()
            ? body.geminiApiKey.trim()
            : undefined,
        geminiModel:
          typeof body.geminiModel === "string" && body.geminiModel.trim()
            ? body.geminiModel.trim()
            : undefined,
        openaiBaseUrl:
          typeof body.openaiBaseUrl === "string" && body.openaiBaseUrl.trim()
            ? body.openaiBaseUrl.trim()
            : undefined,
        openaiApiKey:
          typeof body.openaiApiKey === "string" && body.openaiApiKey.trim()
            ? body.openaiApiKey.trim()
            : undefined,
        openaiModel:
          typeof body.openaiModel === "string" && body.openaiModel.trim()
            ? body.openaiModel.trim()
            : undefined,
      },
    });

    return NextResponse.json({
      ok: true,
      provider: result.provider,
      model: result.model,
      sample: result.variants[0],
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "AI connection test failed" },
      { status: 400 }
    );
  }
}
