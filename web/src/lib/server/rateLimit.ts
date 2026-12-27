import 'server-only';

export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, number[]>();
  return {
    check(key: string, now: number = Date.now()): { ok: boolean; retryAfterS: number } {
      if (hits.size > 10_000) hits.clear(); // bound memory on a long-lived instance
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { ok: false, retryAfterS: Math.ceil((windowMs - (now - recent[0])) / 1000) };
      }
      recent.push(now);
      hits.set(key, recent);
      return { ok: true, retryAfterS: 0 };
    },
  };
}
