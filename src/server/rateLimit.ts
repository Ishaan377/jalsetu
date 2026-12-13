export interface RateLimiter {
  /** Records one request for `key`; false once the key is over the limit for this window. */
  take(key: string): boolean;
}

/**
 * Fixed-window, in-memory limiter. Best effort only: each serverless instance keeps its own
 * counts and they reset when the instance is recycled (documented in the README).
 */
export function createRateLimiter(
  limit = 10,
  windowMs = 60_000,
  now: () => number = Date.now,
): RateLimiter {
  const hits = new Map<string, { start: number; count: number }>();
  return {
    take(key) {
      const t = now();
      const h = hits.get(key);
      if (!h || t - h.start > windowMs) {
        hits.set(key, { start: t, count: 1 });
        if (hits.size > 5000) hits.clear();
        return true;
      }
      h.count++;
      return h.count <= limit;
    },
  };
}
