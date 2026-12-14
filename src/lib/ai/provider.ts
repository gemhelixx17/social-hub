import { store } from "@/lib/db/store";
import type { AiProviderType, Platform, WorkspaceAiConfig } from "@/lib/db/types";
import { PLATFORM_LIMITS } from "@/lib/platforms/constraints";
import { decryptSecret } from "@/lib/security/crypto";
import { isMockMode } from "@/lib/utils";

export type AiTone = "casual" | "professional" | "witty" | "concise";

export interface AiCaptionRequest {
  topic: string;
  tone?: AiTone;
  includeHashtags?: boolean;
  platforms: Platform[];
  workspaceId?: string;
  overrideConfig?: AiOverrideInput;
}

export interface AiOverrideInput {
  provider?: AiProviderType;
  geminiApiKey?: string;
  geminiModel?: string;
  openaiBaseUrl?: string;
  openaiApiKey?: string;
  openaiModel?: string;
}

export interface AiCaptionVariant {
  label: string;
  caption: string;
  firstComment: string;
}

export interface AiCaptionResponse {
  provider: "gemini" | "openai_compatible" | "studio-mock";
  model: string;
  variants: AiCaptionVariant[];
}

export interface ResolvedAiSettings {
  provider: AiProviderType;
  geminiApiKey: string;
  geminiModel: string;
  openaiBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
}

function safeDecrypt(encrypted?: string | null): string {
  if (!encrypted) return "";
  try {
    return decryptSecret(encrypted);
  } catch {
    return "";
  }
}

export function maskSecretHint(secret?: string | null): string | null {
  if (!secret || secret.length < 6) return secret ? "••••" : null;
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

export async function resolveEffectiveAiSettings(
  workspaceId?: string,
  override?: AiOverrideInput
): Promise<{ resolved: ResolvedAiSettings; stored: WorkspaceAiConfig }> {
  const stored: WorkspaceAiConfig = workspaceId
    ? await store.getWorkspaceAiConfig(workspaceId)
    : {};

  const storedGeminiKey = safeDecrypt(stored.geminiApiKeyEncrypted);
  const storedOpenaiKey = safeDecrypt(stored.openaiApiKeyEncrypted);

  const geminiApiKey =
    override?.geminiApiKey?.trim() ||
    storedGeminiKey ||
    process.env.GEMINI_API_KEY?.trim() ||
    "";
  const geminiModel =
    override?.geminiModel?.trim() ||
    stored.geminiModel?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    "gemini-2.5-flash";

  const openaiBaseUrl =
    override?.openaiBaseUrl?.trim() ||
    stored.openaiBaseUrl?.trim() ||
    process.env.OPENAI_BASE_URL?.trim() ||
    "https://api.openai.com/v1";
  const openaiApiKey =
    override?.openaiApiKey?.trim() ||
    storedOpenaiKey ||
    process.env.OPENAI_API_KEY?.trim() ||
    "";
  const openaiModel =
    override?.openaiModel?.trim() ||
    stored.openaiModel?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "gpt-4o-mini";

  const envProvider =
    process.env.AI_PROVIDER === "openai_compatible" || process.env.AI_PROVIDER === "gemini"
      ? (process.env.AI_PROVIDER as AiProviderType)
      : undefined;

  let provider: AiProviderType | undefined =
    override?.provider || stored.provider || envProvider;
  if (!provider) {
    if (!geminiApiKey && (openaiApiKey || stored.openaiBaseUrl || process.env.OPENAI_BASE_URL)) {
      provider = "openai_compatible";
    } else {
      provider = "gemini";
    }
  }

  return {
    stored,
    resolved: {
      provider,
      geminiApiKey,
      geminiModel,
      openaiBaseUrl,
      openaiApiKey,
      openaiModel,
    },
  };
}

export async function getPublicAiSettings(workspaceId: string) {
  const { resolved, stored } = await resolveEffectiveAiSettings(workspaceId);
  const storedGemini = safeDecrypt(stored.geminiApiKeyEncrypted);
  const storedOpenai = safeDecrypt(stored.openaiApiKeyEncrypted);

  return {
    provider: resolved.provider,
    geminiModel: resolved.geminiModel,
    hasGeminiKey: Boolean(resolved.geminiApiKey),
    geminiKeySource: storedGemini
      ? "workspace"
      : process.env.GEMINI_API_KEY
        ? "env"
        : "none",
    geminiKeyHint: maskSecretHint(storedGemini || process.env.GEMINI_API_KEY),
    openaiBaseUrl: resolved.openaiBaseUrl,
    openaiModel: resolved.openaiModel,
    hasOpenaiKey: Boolean(resolved.openaiApiKey),
    openaiKeySource: storedOpenai
      ? "workspace"
      : process.env.OPENAI_API_KEY
        ? "env"
        : "none",
    openaiKeyHint: maskSecretHint(storedOpenai || process.env.OPENAI_API_KEY),
  };
}

function clampToShortestPlatform(text: string, platforms: Platform[]): string {
  if (platforms.length === 0) return text;
  const minLimit = Math.min(...platforms.map((p) => PLATFORM_LIMITS[p].maxCaptionLength));
  return text.length <= minLimit ? text : `${text.slice(0, minLimit - 3)}...`;
}

function looksIndonesian(text: string): boolean {
  return /\b(dan|untuk|yang|dengan|atau|cara|tips|promo|diskon|bisa|buat|kami|kita|anda|kamu|yuk|gratis|baru|lebih|mudah|cepat|sekarang|konten|bisnis|jualan|produk)\b/i.test(
    text
  );
}

function buildMockVariants(req: AiCaptionRequest): AiCaptionVariant[] {
  const topic = req.topic.trim();
  const tone = req.tone || "professional";
  const isId = looksIndonesian(topic);

  if (isId) {
    const tags =
      req.includeHashtags !== false ? "#KontenKreator #StrategiKonten #BisnisDigital" : "";
    const idHooks: Record<AiTone, [string, string, string]> = {
      professional: [
        `Strategi praktis ${topic} agar lebih konsisten tanpa buang banyak waktu:`,
        `Kenapa ${topic} makin penting untuk pertumbuhan brand saat ini?`,
        `${topic}: 3 langkah sederhana yang bisa langsung Anda terapkan hari ini.`,
      ],
      casual: [
        `Jujur, ${topic} bikin kerjaan konten mingguan jadi jauh lebih ringan!`,
        `Sedikit cerita di balik ${topic} — semoga bisa jadi inspirasi buat kamu juga.`,
        `Lagi eksplor cara baru soal ${topic}. Menurut kalian gimana?`,
      ],
      witty: [
        `Plot twist: ${topic} ternyata nggak perlu buka 10 tab browser sekaligus.`,
        `Kurangi drama revisi, perbanyak hasil dari ${topic}.`,
        `Sebelum vs sesudah rutin menerapkan ${topic}: beda jauh!`,
      ],
      concise: [
        `${topic} — dibuat sekali, tayang ke semua channel.`,
        `Eksekusi ${topic} lebih cepat dan terstruktur.`,
        `Satu alur kerja rapi untuk ${topic}.`,
      ],
    };
    const [h1, h2, h3] = idHooks[tone];
    return [
      {
        label: "Hook & Edukasi",
        caption: clampToShortestPlatform(
          `${h1}\n\n1. Siapkan konsep inti & visual utama\n2. Sesuaikan gaya bahasa tiap platform\n3. Jadwalkan di jam aktif audiens`,
          req.platforms
        ),
        firstComment: tags,
      },
      {
        label: "Storytelling",
        caption: clampToShortestPlatform(
          `${h2}\n\nSimpan postingan ini sebagai pengingat dan tulis pendapatmu di kolom komentar.`,
          req.platforms
        ),
        firstComment: tags,
      },
      {
        label: "Singkat & CTA",
        caption: clampToShortestPlatform(h3, req.platforms),
        firstComment: tags,
      },
    ];
  }

  const tags =
    req.includeHashtags !== false ? "#CreatorWorkflow #ContentStrategy #SocialAutomation" : "";
  const toneHooks: Record<AiTone, [string, string, string]> = {
    professional: [
      `How we streamlined ${topic} across every channel without switching tabs:`,
      `A quick breakdown of ${topic} — what actually moves the needle this quarter.`,
      `${topic}: 3 practical takeaways you can apply today.`,
    ],
    casual: [
      `Honestly, ${topic} changed how we ship content every week.`,
      `Quick behind-the-scenes look at ${topic} — hope this saves you a few hours!`,
      `Trying out a cleaner approach to ${topic}. What do you think?`,
    ],
    witty: [
      `Plot twist: ${topic} doesn't need 6 open browser tabs anymore.`,
      `Less tab chaos, more ${topic}. Your future self says thanks.`,
      `Me before ${topic} vs. me after automating the whole queue.`,
    ],
    concise: [
      `${topic} — built once, published everywhere.`,
      `Ship ${topic} faster from a single queue.`,
      `One draft. Five platforms. Zero friction on ${topic}.`,
    ],
  };
  const [hook1, hook2, hook3] = toneHooks[tone];
  return [
    {
      label: "Hook & Value",
      caption: clampToShortestPlatform(
        `${hook1}\n\n1. Draft once with per-channel tweaks\n2. Queue to peak time slots\n3. Track every delivery automatically`,
        req.platforms
      ),
      firstComment: tags,
    },
    {
      label: "Storytelling",
      caption: clampToShortestPlatform(
        `${hook2}\n\nSave this post for your next content sprint and share your workflow below.`,
        req.platforms
      ),
      firstComment: tags,
    },
    {
      label: "Short & Punchy",
      caption: clampToShortestPlatform(hook3, req.platforms),
      firstComment: tags,
    },
  ];
}

function buildPrompts(req: AiCaptionRequest) {
  const maxLen =
    req.platforms.length > 0
      ? Math.min(...req.platforms.map((p) => PLATFORM_LIMITS[p].maxCaptionLength))
      : 2200;

  const systemPrompt = [
    "You are an expert social media copywriter.",
    "CRITICAL LANGUAGE RULE: Detect the language of the user's topic/prompt and write ALL captions, labels, and hashtags naturally in THAT EXACT SAME LANGUAGE (for example, write fluent natural Bahasa Indonesia if the prompt is in Indonesian; write English if in English). Never output robotic template filler.",
    "Always return STRICT valid JSON only with this exact shape:",
    '{"variants":[{"label":"...","caption":"...","firstComment":"..."}]}',
    "Produce 3 distinct variants: 1) Educational/Hook with clear structure, 2) Storytelling/Relatable, 3) Short & Punchy with CTA.",
  ].join("\n");

  const userPrompt = [
    `Topic / Brief: "${req.topic.trim()}"`,
    `Tone: ${req.tone || "professional"}`,
    `Target Platforms: ${req.platforms.join(", ") || "instagram, facebook"}`,
    `Max caption length: ${maxLen} characters.`,
    req.includeHashtags !== false
      ? "Include 3-5 relevant hashtags in firstComment (or empty string if none)."
      : "Leave firstComment as an empty string.",
  ].join("\n");

  return { systemPrompt, userPrompt, maxLen };
}

export function extractAiVariantsJson(
  rawText: string,
  platforms: Platform[]
): AiCaptionVariant[] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let jsonCandidate = cleaned;
  if (!jsonCandidate.startsWith("{")) {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      jsonCandidate = cleaned.slice(start, end + 1);
    }
  }

  const parsed = JSON.parse(jsonCandidate) as { variants?: AiCaptionVariant[] };
  if (!Array.isArray(parsed.variants) || parsed.variants.length === 0) {
    throw new Error("AI response did not include any caption variants.");
  }

  return parsed.variants.slice(0, 3).map((v, idx) => ({
    label: String(v.label || `Variant ${idx + 1}`).slice(0, 60),
    caption: clampToShortestPlatform(String(v.caption || "").trim(), platforms),
    firstComment: String(v.firstComment || "").trim(),
  }));
}

export function normalizeOpenAiCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  platforms: Platform[]
): Promise<{ modelUsed: string; variants: AiCaptionVariant[] }> {
  const attemptModel = async (modelId: string) => {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelId
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.8,
          },
        }),
      }
    );

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string; code?: number };
    };
    return { res, data };
  };

  let { res, data } = await attemptModel(model);
  if (res.status === 404 && model !== "gemini-flash-latest") {
    ({ res, data } = await attemptModel("gemini-flash-latest"));
    if (res.ok) model = "gemini-flash-latest";
  }

  if (!res.ok) {
    throw new Error(
      `Gemini API error (${res.status}): ${data.error?.message || "Request failed"}`
    );
  }

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini API returned an empty response.");
  }

  return {
    modelUsed: model,
    variants: extractAiVariantsJson(rawText, platforms),
  };
}

async function callOpenAiCompatible(
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  platforms: Platform[]
): Promise<AiCaptionVariant[]> {
  const endpoint = normalizeOpenAiCompletionsUrl(baseUrl);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.8,
    }),
  });

  const text = await res.text();
  let json: {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  } = {};
  try {
    json = JSON.parse(text);
  } catch {
    if (!res.ok) {
      throw new Error(`OpenAI-compatible error (${res.status}): ${text.slice(0, 200)}`);
    }
  }

  if (!res.ok) {
    throw new Error(
      `OpenAI-compatible error (${res.status}): ${json.error?.message || text.slice(0, 200)}`
    );
  }

  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI-compatible endpoint returned an empty message.");
  }

  return extractAiVariantsJson(content, platforms);
}

export async function generateAiCaptions(
  req: AiCaptionRequest
): Promise<AiCaptionResponse> {
  const { resolved } = await resolveEffectiveAiSettings(
    req.workspaceId,
    req.overrideConfig
  );
  const { systemPrompt, userPrompt } = buildPrompts(req);

  if (resolved.provider === "openai_compatible") {
    const hasEndpoint = Boolean(resolved.openaiBaseUrl);
    const hasKeyOrLocal =
      Boolean(resolved.openaiApiKey) ||
      /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(resolved.openaiBaseUrl);

    if (hasEndpoint && hasKeyOrLocal) {
      const variants = await callOpenAiCompatible(
        resolved.openaiBaseUrl,
        resolved.openaiApiKey,
        resolved.openaiModel,
        systemPrompt,
        userPrompt,
        req.platforms
      );
      return {
        provider: "openai_compatible",
        model: resolved.openaiModel,
        variants,
      };
    }
  } else if (resolved.geminiApiKey) {
    const out = await callGemini(
      resolved.geminiApiKey,
      resolved.geminiModel,
      systemPrompt,
      userPrompt,
      req.platforms
    );
    return {
      provider: "gemini",
      model: out.modelUsed,
      variants: out.variants,
    };
  }

  // Secondary check: if user switched provider in UI without key, check if the other provider has a key? No, explicit error is much clearer than silently using wrong provider.
  if (!isMockMode()) {
    throw new Error(
      "AI Writer belum dikonfigurasi. Buka Settings → AI Writer (atau isi GEMINI_API_KEY / OPENAI_* di .env) terlebih dahulu."
    );
  }

  return {
    provider: "studio-mock",
    model: "studio-mock",
    variants: buildMockVariants(req),
  };
}
