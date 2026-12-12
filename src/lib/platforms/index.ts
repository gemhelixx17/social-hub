import type { ChannelRecord, Platform } from "@/lib/db/types";
import { decryptSecret } from "@/lib/security/crypto";
import { facebookAdapter } from "./facebook";
import { instagramAdapter } from "./instagram";
import { threadsAdapter } from "./threads";
import { tiktokAdapter } from "./tiktok";
import { youtubeAdapter } from "./youtube";
import type { DecryptedChannel, PlatformAdapter } from "./types";

const ADAPTERS: Record<Platform, PlatformAdapter> = {
  instagram: instagramAdapter,
  facebook: facebookAdapter,
  threads: threadsAdapter,
  youtube: youtubeAdapter,
  tiktok: tiktokAdapter,
};

export function getPlatformAdapter(platform: Platform): PlatformAdapter {
  const adapter = ADAPTERS[platform];
  if (!adapter) {
    throw new Error(`Unsupported platform: ${platform}`);
  }
  return adapter;
}

export function listPlatformAdapters(): PlatformAdapter[] {
  return Object.values(ADAPTERS);
}

export function hydrateDecryptedChannel(channel: ChannelRecord): DecryptedChannel {
  return {
    ...channel,
    accessToken: decryptSecret(channel.accessTokenEncrypted),
    refreshToken: channel.refreshTokenEncrypted
      ? decryptSecret(channel.refreshTokenEncrypted)
      : null,
  };
}
