/**
 * Portal Único client (skill siscomex):
 * - every query carries `Authorization: <Set-Token>` and `X-CSRF-Token` from the AuthGate;
 * - one query at a time (serial queue), spaced evenly to at most SISCOMEX_MAX_RPM per minute;
 * - 401/403 → drop the session and authenticate again ONCE (the gate still enforces 60 s); a second 401/403
 *   aborts with SiscomexAuthError (the message carries no token, number or document — the logger masks too);
 * - the authentication itself is never retried automatically (the Portal rejects frequent attempts).
 */
import type { ZodType } from 'zod';
import { createClient, type ClientOpts } from '@/lib/http/client';
import { HttpError } from '@/lib/http/errors';
import { createLogger, type Logger } from '@/lib/log';
import { createAuthGate, SiscomexAuthError, type AuthGate } from './auth';

export const AUTH_PATH = '/portal/api/autenticar';

export type SiscomexClientOpts = {
  baseUrl: string;
  roleType: string;
  maxRpm: number;
  /** undici Agent with the certificate (mTLS) and the matching fetch. */
  agent?: object;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: Logger;
  /** Injected in tests; by default built on the same base URL. */
  gate?: AuthGate;
};

export function createSiscomexClient(opts: SiscomexClientOpts) {
  const log = (opts.log ?? createLogger()).child({ component: 'siscomex' });
  const common: Pick<ClientOpts, 'baseUrl' | 'timeoutMs'> & Partial<ClientOpts> = {
    baseUrl: opts.baseUrl,
    timeoutMs: 60_000,
    ...(opts.agent ? { agent: opts.agent } : {}),
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.sleep ? { sleep: opts.sleep } : {}),
    log,
  };
  // Authentication: no retry, no rate limit (the gate owns its pacing).
  const authHttp = createClient(common);
  const http = createClient({
    ...common,
    rateLimit: { requestsPerMinute: opts.maxRpm, burst: 1 },
    retry: { max: 2, minDelayMs: 5_000, on: [429, 502, 503, 504, 'timeout', 'network'] },
  });

  const gate =
    opts.gate ??
    createAuthGate({
      ...(opts.now ? { now: opts.now } : {}),
      ...(opts.sleep ? { sleep: opts.sleep } : {}),
      log,
      post: async () => {
        try {
          const r = await authHttp.request('POST', AUTH_PATH, { headers: { 'Role-Type': opts.roleType } });
          return { status: r.status, headers: r.headers };
        } catch (e) {
          if (e instanceof HttpError) return { status: e.status, headers: new Headers() };
          throw e;
        }
      },
    });

  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  const denied = (e: unknown) => e instanceof HttpError && (e.status === 401 || e.status === 403);

  async function get<T>(path: string, schema: ZodType<T>): Promise<T> {
    return serial(async () => {
      const call = async () => {
        const s = await gate.getSession();
        return http.get(path, { schema, headers: { Authorization: s.token, 'X-CSRF-Token': s.csrf } });
      };
      try {
        return await call();
      } catch (e) {
        if (!denied(e)) throw e;
        log.warn('siscomex.session.denied', { status: (e as HttpError).status, path });
        gate.invalidate();
        try {
          return await call();
        } catch (again) {
          if (!denied(again)) throw again;
          gate.invalidate();
          throw new SiscomexAuthError(`Portal Único recusou a sessão duas vezes (HTTP ${(again as HttpError).status}); ingestão interrompida.`);
        }
      }
    });
  }

  return { get, gate };
}

export type SiscomexClient = ReturnType<typeof createSiscomexClient>;
