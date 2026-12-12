interface RateBucket {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __vsbRateLimitStore?: Map<string, RateBucket>;
};

const buckets: Map<string, RateBucket> =
  globalForRateLimit.__vsbRateLimitStore ?? new Map<string, RateBucket>();

if (!globalForRateLimit.__vsbRateLimitStore) {
  globalForRateLimit.__vsbRateLimitStore = buckets;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAfterSeconds: number;
}

export function checkRateLimit(key: string, limit: number, windowMs = 60_000): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const existing = buckets.get(key) ?? { timestamps: [] };
  const valid = existing.timestamps.filter((ts) => ts > windowStart);

  if (valid.length >= limit) {
    const oldest = valid[0] ?? now;
    const resetAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps: valid });
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAfterSeconds,
    };
  }

  valid.push(now);
  buckets.set(key, { timestamps: valid });
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - valid.length),
    resetAfterSeconds: Math.ceil(windowMs / 1000),
  };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "127.0.0.1";
  }
  return request.headers.get("x-real-ip") || "127.0.0.1";
}
