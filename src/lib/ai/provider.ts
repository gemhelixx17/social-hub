import type { Platform } from "@/lib/db/types";

export interface AiCaptionRequest {
  topic: string;
  tone?: "casual" | "professional" | "witty" | "concise";
  platforms: Platform[];
}

export interface AiCaptionProvider {
  readonly name: string;
  isConfigured(): boolean;
  generateCaption(request: AiCaptionRequest): Promise<string>;
}

export class PlaceholderAiProvider implements AiCaptionProvider {
  readonly name = "unconfigured";

  isConfigured(): boolean {
    return false;
  }

  async generateCaption(_request: AiCaptionRequest): Promise<string> {
    throw new Error("AI Assistant is a Phase 2 feature and not enabled yet.");
  }
}

export const aiProvider: AiCaptionProvider = new PlaceholderAiProvider();
