import { describe, expect, it } from 'vitest';
import { createRateLimiter, rateLimitFromEnv } from './rateLimit';

describe('createRateLimiter', () => {
  it('libera até o limite e recusa o seguinte com Retry-After até o fim da janela', () => {
    const rl = createRateLimiter({ limit: 3, windowMs: 60_000 });
    expect(rl.hit('u1', 0)).toEqual({ ok: true, remaining: 2 });
    rl.hit('u1', 1_000);
    expect(rl.hit('u1', 2_000)).toEqual({ ok: true, remaining: 0 });
    expect(rl.hit('u1', 2_500)).toEqual({ ok: false, retryAfterSec: 58 });
    expect(rl.hit('u1', 59_999)).toEqual({ ok: false, retryAfterSec: 1 });
  });

  it('janela nova zera a contagem', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000 });
    rl.hit('u1', 0);
    expect(rl.hit('u1', 10).ok).toBe(false);
    expect(rl.hit('u1', 60_000)).toEqual({ ok: true, remaining: 0 });
  });

  it('conta cada usuário separadamente', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000 });
    rl.hit('u1', 0);
    expect(rl.hit('u1', 1).ok).toBe(false);
    expect(rl.hit('u2', 1).ok).toBe(true);
  });

  it('memória limitada: com muitos usuários descarta as janelas mais antigas', () => {
    const rl = createRateLimiter({ limit: 5, windowMs: 60_000, maxKeys: 100 });
    for (let i = 0; i < 1_000; i++) rl.hit(`u${i}`, i);
    expect(rl.size()).toBeLessThanOrEqual(100);
    expect(rl.hit('u999', 1_000).ok).toBe(true); // the most recent users are kept
  });
});

describe('rateLimitFromEnv', () => {
  it.each([
    [undefined, 240],
    ['600', 600],
    ['0', 240],
    ['-5', 240],
    ['abc', 240],
    ['1.5', 240],
  ])('API_RATE_LIMIT=%s → %d', (v, n) => {
    expect(rateLimitFromEnv({ API_RATE_LIMIT: v })).toBe(n);
  });
});
