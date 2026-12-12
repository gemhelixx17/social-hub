import type { ChannelRecord } from "@/lib/db/types";

export function sanitizeChannelForClient(ch: ChannelRecord) {
  const {
    accessTokenEncrypted: _a,
    refreshTokenEncrypted: _r,
    ...safe
  } = ch;
  return safe;
}
