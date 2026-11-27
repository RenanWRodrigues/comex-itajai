/**
 * AuthGate: the only way to get a Portal Único session (skill siscomex, ADR 0004).
 * - reuses the session while it is younger than 55 min (the token lasts 60);
 * - never starts an authentication less than 60 s after the previous attempt — it waits instead (the Portal
 *   rejects faster ones), even when many callers ask at once: one authentication in flight, shared (mutex);
 * - reads Set-Token and X-CSRF-Token from the response headers; keeps them only in memory.
 * The clock and the sleep are injectable for tests. Tokens never reach a log or an error message.
 */
import { createLogger, type Logger } from '@/lib/log';

export const SESSION_MAX_AGE_MS = 55 * 60_000;
export const MIN_AUTH_INTERVAL_MS = 60_000;

export type Session = { token: string; csrf: string; obtainedAt: number };
export type AuthResponse = { status: number; headers: Headers };

export class SiscomexAuthError extends Error {
  override readonly name = 'SiscomexAuthError';
}

export type AuthGateOpts = {
  /** Performs POST /portal/api/autenticar (mTLS + Role-Type) and returns status and headers. */
  post: () => Promise<AuthResponse>;
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
  log?: Logger;
  maxAgeMs?: number;
  minIntervalMs?: number;
};

export type AuthGate = {
  getSession(): Promise<Session>;
  /** Drops the session (after a 401/403); the next getSession authenticates again, still respecting 60 s. */
  invalidate(): void;
  /** For diagnostics/tests: when the last authentication started (ms), or null. */
  lastAttemptAt(): number | null;
};

export function createAuthGate(opts: AuthGateOpts): AuthGate {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const log = (opts.log ?? createLogger()).child({ component: 'siscomex.auth' });
  const maxAge = opts.maxAgeMs ?? SESSION_MAX_AGE_MS;
  const minInterval = opts.minIntervalMs ?? MIN_AUTH_INTERVAL_MS;

  let session: Session | null = null;
  let lastAttempt: number | null = null;
  let inflight: Promise<Session> | null = null;

  const authenticate = async (): Promise<Session> => {
    if (lastAttempt !== null) {
      const wait = minInterval - (now() - lastAttempt);
      if (wait > 0) {
        log.info('siscomex.auth.wait', { wait_ms: wait });
        await sleep(wait);
      }
    }
    lastAttempt = now();
    const r = await opts.post();
    if (r.status < 200 || r.status >= 300) throw new SiscomexAuthError(`Portal Único recusou a autenticação (HTTP ${r.status}).`);
    const token = r.headers.get('set-token');
    const csrf = r.headers.get('x-csrf-token');
    if (!token || !csrf) throw new SiscomexAuthError('Portal Único não devolveu Set-Token e X-CSRF-Token na autenticação.');
    session = { token, csrf, obtainedAt: now() };
    log.info('siscomex.auth.ok');
    return session;
  };

  return {
    async getSession() {
      if (session && now() - session.obtainedAt < maxAge) return session;
      inflight ??= authenticate().finally(() => {
        inflight = null;
      });
      return inflight;
    },
    invalidate() {
      session = null;
    },
    lastAttemptAt: () => lastAttempt,
  };
}
