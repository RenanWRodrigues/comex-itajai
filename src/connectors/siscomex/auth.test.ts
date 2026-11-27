import { describe, it, expect, vi } from 'vitest';
import { createAuthGate, MIN_AUTH_INTERVAL_MS, SESSION_MAX_AGE_MS, SiscomexAuthError } from './auth';
import { createLogger } from '@/lib/log';

const ok = () => ({ headers: new Headers({ 'Set-Token': 't', 'X-CSRF-Token': 'c' }), status: 200 });

describe('AuthGate', () => {
  it('reutiliza a sessão por até 55 minutos', async () => {
    let now = 0;
    const post = vi.fn(async () => ok());
    const gate = createAuthGate({ post, now: () => now });
    await gate.getSession();
    now += 54 * 60_000;
    await gate.getSession();
    expect(post).toHaveBeenCalledTimes(1);
    now += 2 * 60_000;
    await gate.getSession();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('nunca autentica duas vezes em menos de 60 s, mesmo com chamadas concorrentes', async () => {
    vi.useFakeTimers();
    let now = 0;
    const post = vi.fn(async () => ok());
    const gate = createAuthGate({
      post,
      now: () => now,
      sleep: (ms) => {
        now += ms;
        return vi.advanceTimersByTimeAsync(ms);
      },
    });
    await Promise.all([gate.getSession(), gate.getSession(), gate.getSession()]);
    expect(post).toHaveBeenCalledTimes(1);
    gate.invalidate();
    now += 10_000;
    const p = gate.getSession();
    await vi.advanceTimersByTimeAsync(50_000);
    await p;
    expect(post).toHaveBeenCalledTimes(2);
    expect(now).toBeGreaterThanOrEqual(60_000);
    vi.useRealTimers();
  });
});

describe('AuthGate — falhas e segurança', () => {
  it('devolve token e CSRF dos headers e guarda quando os obteve', async () => {
    const gate = createAuthGate({ post: async () => ok(), now: () => 1234 });
    await expect(gate.getSession()).resolves.toEqual({ token: 't', csrf: 'c', obtainedAt: 1234 });
    expect(gate.lastAttemptAt()).toBe(1234);
    expect(SESSION_MAX_AGE_MS).toBe(55 * 60_000);
    expect(MIN_AUTH_INTERVAL_MS).toBe(60_000);
  });

  it('recusa sem status 2xx ou sem os headers, sem expor nada da resposta', async () => {
    const refused = createAuthGate({ post: async () => ({ status: 403, headers: new Headers({ 'Set-Token': 'segredo' }) }) });
    await expect(refused.getSession()).rejects.toThrow(new SiscomexAuthError('Portal Único recusou a autenticação (HTTP 403).'));
    const partial = createAuthGate({ post: async () => ({ status: 200, headers: new Headers({ 'Set-Token': 'segredo' }) }) });
    const err = (await partial.getSession().catch((e) => e)) as Error;
    expect(err).toBeInstanceOf(SiscomexAuthError);
    expect(err.message).not.toContain('segredo');
  });

  it('falha também conta como tentativa: a próxima espera os 60 s', async () => {
    let now = 0;
    const waits: number[] = [];
    let first = true;
    const gate = createAuthGate({
      post: async () => (first ? ((first = false), { status: 500, headers: new Headers() }) : ok()),
      now: () => now,
      sleep: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    });
    await expect(gate.getSession()).rejects.toThrow(/HTTP 500/);
    now += 5_000;
    await gate.getSession();
    expect(waits).toEqual([55_000]);
  });

  it('o log registra a espera e o sucesso, nunca o token', async () => {
    const lines: string[] = [];
    let now = 0;
    const gate = createAuthGate({
      post: async () => ({ status: 200, headers: new Headers({ 'Set-Token': 'Bearer abc.def', 'X-CSRF-Token': 'csrf-xyz' }) }),
      now: () => now,
      sleep: async (ms) => void (now += ms),
      log: createLogger({ level: 'info', sink: (l) => lines.push(l) }),
    });
    await gate.getSession();
    gate.invalidate();
    await gate.getSession();
    expect(lines.map((l) => JSON.parse(l).msg)).toEqual(['siscomex.auth.ok', 'siscomex.auth.wait', 'siscomex.auth.ok']);
    expect(lines.join('\n')).not.toMatch(/abc\.def|csrf-xyz/);
  });
});
