import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { generateAiCaptions } from "@/lib/ai/provider";
import { SUPPORTED_PLATFORMS, type Platform } from "@/lib/db/types";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const captionSchema = z.object({
  topic: z.string().min(2, "Enter a short topic or prompt").max(600),
  tone: z.enum(["casual", "professional", "witty", "concise"]).optional().default("professional"),
  includeHashtags: z.boolean().optional().default(true),
  platforms: z
    .array(z.enum(SUPPORTED_PLATFORMS as [string, ...string[]]))
    .optional()
    .default(["instagram"]),
});

export async function POST(request: NextRequest) {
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

  const parsed = captionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid AI prompt" },
      { status: 400 }
    );
  }

  try {
    const result = await generateAiCaptions({
      workspaceId: auth.session.workspace.id,
      topic: parsed.data.topic,
      tone: parsed.data.tone,
      includeHashtags: parsed.data.includeHashtags,
      platforms: parsed.data.platforms as Platform[],
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI generation failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
