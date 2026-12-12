import type { Platform } from "@/lib/db/types";
import { PLATFORM_LIMITS } from "@/lib/platforms/constraints";

export type AiTone = "casual" | "professional" | "witty" | "concise";

export interface AiCaptionRequest {
  topic: string;
  tone?: AiTone;
  includeHashtags?: boolean;
  platforms: Platform[];
}

export interface AiCaptionVariant {
  label: string;
  caption: string;
  firstComment: string;
}

export interface AiCaptionResponse {
  provider: "gemini" | "studio-mock";
  variants: AiCaptionVariant[];
}

function clampToShortestPlatform(text: string, platforms: Platform[]): string {
  if (platforms.length === 0) return text;
  const minLimit = Math.min(...platforms.map((p) => PLATFORM_LIMITS[p].maxCaptionLength));
  return text.length <= minLimit ? text : `${text.slice(0, minLimit - 3)}...`;
}

function buildMockVariants(req: AiCaptionRequest): AiCaptionVariant[] {
  const topic = req.topic.trim();
  const tone = req.tone || "professional";
  const tags = req.includeHashtags !== false ? "#CreatorWorkflow #ContentStrategy #SocialAutomation" : "";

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
        `${hook2}\n\nSave this post for your next content sprint and share what your workflow looks like below.`,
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

export async function generateAiCaptions(req: AiCaptionRequest): Promise<AiCaptionResponse> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const prompt = [
        `Generate 3 distinct social media caption variants for topic: "${req.topic}".`,
        `Tone: ${req.tone || "professional"}.`,
        `Target platforms: ${req.platforms.join(", ") || "instagram, facebook"}.`,
        `Return strict JSON: {"variants":[{"label":"Hook & Value","caption":"...","firstComment":"#tag1 #tag2"}]}.`,
      ].join(" ");

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        }
      );

      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText) as { variants?: AiCaptionVariant[] };
          if (Array.isArray(parsed.variants) && parsed.variants.length > 0) {
            return { provider: "gemini", variants: parsed.variants.slice(0, 3) };
          }
        }
      }
    } catch {
      // Fall back gracefully to local studio generator if Gemini call fails
    }
  }

  return {
    provider: "studio-mock",
    variants: buildMockVariants(req),
  };
}
