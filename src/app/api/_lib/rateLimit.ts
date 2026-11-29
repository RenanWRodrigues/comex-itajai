/**
 * Per-user rate limit of the internal API (prompt 20): a fixed window per user id, in the memory of the server
 * instance. On Vercel each warm instance counts on its own, so the real ceiling is `limit × instances` — enough to stop
 * a runaway script or a stuck client loop, which is the goal; it is not a billing-grade quota.
 * Pure apart from the Map: the clock is injected, so tests are deterministic.
 */
export type RateLimitResult = { ok: true; remaining: number } | { ok: false; retryAfterSec: number };

export function createRateLimiter({ limit, windowMs, maxKeys = 10_000 }: { limit: number; windowMs: number; maxKeys?: number }) {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    hit(key: string, now: number): RateLimitResult {
      let w = windows.get(key);
      if (!w || now - w.start >= windowMs) {
        // Keep memory bounded: drop expired windows when the map grows (oldest first, Map keeps insertion order).
        if (!w && windows.size >= maxKeys) {
          for (const [k, v] of windows) {
            if (now - v.start >= windowMs || windows.size >= maxKeys) windows.delete(k);
            if (windows.size < maxKeys) break;
          }
        }
        w = { start: now, count: 0 };
        windows.delete(key);
        windows.set(key, w);
      }
      w.count += 1;
      if (w.count > limit) return { ok: false, retryAfterSec: Math.max(1, Math.ceil((w.start + windowMs - now) / 1000)) };
      return { ok: true, remaining: limit - w.count };
    },
    size: () => windows.size,
  };
}

/** API_RATE_LIMIT (requests per minute per user, default 240); invalid or ≤ 0 falls back to the default. */
export function rateLimitFromEnv(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.API_RATE_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 240;
}

const g = globalThis as typeof globalThis & { __comexRateLimiter?: ReturnType<typeof createRateLimiter> };

/** The app's limiter (one per server process, kept across dev reloads). */
export function apiRateLimiter() {
  g.__comexRateLimiter ??= createRateLimiter({ limit: rateLimitFromEnv(), windowMs: 60_000 });
  return g.__comexRateLimiter;
}

/** Tests only: start from a clean limiter (optionally with another limit). */
export function resetApiRateLimiter(limit?: number): void {
  g.__comexRateLimiter = createRateLimiter({ limit: limit ?? rateLimitFromEnv(), windowMs: 60_000 });
}
