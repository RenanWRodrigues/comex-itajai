/**
 * The single HTTP client of the connectors (skill conector-api; server-side only).
 * - timeout per attempt (AbortController);
 * - retry with exponential backoff + jitter, never shorter than `minDelayMs`; when the server sends
 *   `Retry-After` (seconds or HTTP date) the client waits exactly that, without jitter;
 * - optional token-bucket rate limit (src/lib/http/ratelimit.ts);
 * - optional Zod schema: a response in another format raises SchemaError (the source changed);
 * - optional `agent` (undici Dispatcher, e.g. mTLS with the e-CNPJ certificate for Portal Único, prompt 10);
 * - logs through the redacting logger: method, URL without query, status, duration, attempt — never headers.
 * Timeouts and network errors are retried only when `retry.on` lists 'timeout' / 'network'.
 */
import type { ZodType } from 'zod';
import { createLogger, type Logger } from '../log';
import { HttpError, NetworkError, SchemaError, safeUrl, TimeoutError } from './errors';
import { createBucket, type Bucket } from './ratelimit';

export type RetryOn = number | 'timeout' | 'network';
export type RetryOpts = { max: number; minDelayMs: number; maxDelayMs?: number; on: readonly RetryOn[] };

export type ClientOpts = {
  baseUrl: string;
  timeoutMs: number;
  /** `max` = how many times to try again after the first attempt. */
  retry?: RetryOpts;
  rateLimit?: { requestsPerMinute: number; burst?: number };
  /** undici Dispatcher passed to fetch (mTLS, proxy). */
  agent?: object;
  headers?: Record<string, string>;
  /** Injectable for tests. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
  log?: Logger;
};

export type Query = Record<string, string | number | boolean | null | undefined>;
export type RequestOpts<T> = {
  query?: Query;
  headers?: Record<string, string>;
  schema?: ZodType<T>;
  signal?: AbortSignal;
};
export type PostOpts<T> = RequestOpts<T> & { json?: unknown; body?: BodyInit };
export type RawResponse<T> = { status: number; headers: Headers; data: T };

export const USER_AGENT = 'ylumora-comex/0.1';
const BODY_LIMIT = 2048;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Wait asked by `Retry-After` in ms (seconds or HTTP date), or null when absent/invalid. */
export function retryAfterMs(header: string | null, now: number): number | null {
  if (!header) return null;
  const v = header.trim();
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(Number(v) * 1000);
  const at = Date.parse(v);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/** Backoff before retry number `n` (1-based): minDelay·2^(n−1), capped, plus up to 25% jitter. */
export function backoffMs(n: number, retry: RetryOpts, random: () => number): number {
  const cap = Math.max(retry.minDelayMs, retry.maxDelayMs ?? 120_000);
  const base = Math.min(cap, retry.minDelayMs * 2 ** (n - 1));
  return Math.round(base + random() * 0.25 * base);
}

export function buildUrl(baseUrl: string, path: string, query?: Query): string {
  const url = /^https?:\/\//.test(path) ? new URL(path) : new URL(path.replace(/^\//, ''), baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  return url.toString();
}

export type HttpClient = ReturnType<typeof createClient>;

export function createClient(opts: ClientOpts) {
  const doFetch = opts.fetch ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  const random = opts.random ?? Math.random;
  const now = opts.now ?? Date.now;
  const log = (opts.log ?? createLogger()).child({ component: 'http' });
  const retry: RetryOpts = opts.retry ?? { max: 0, minDelayMs: 0, on: [] };
  const bucket: Bucket | null = opts.rateLimit
    ? createBucket({ perMinute: opts.rateLimit.requestsPerMinute, now, ...(opts.rateLimit.burst ? { burst: opts.rateLimit.burst } : {}) })
    : null;

  async function send(method: string, path: string, o: PostOpts<unknown> = {}): Promise<{ res: Response; url: string }> {
    const url = buildUrl(opts.baseUrl, path, o.query);
    const headers: Record<string, string> = { accept: 'application/json', 'user-agent': USER_AGENT, ...opts.headers, ...o.headers };
    let body: BodyInit | undefined = o.body;
    if (o.json !== undefined) {
      body = JSON.stringify(o.json);
      headers['content-type'] = 'application/json';
    }

    for (let attempt = 1; ; attempt++) {
      if (bucket) {
        const wait = bucket.waitMs();
        if (wait > 0) log.info('http.ratelimit', { method, url: safeUrl(url), wait_ms: wait });
        await bucket.take(sleep);
      }
      const canRetry = (what: RetryOn) => attempt <= retry.max && retry.on.includes(what);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
      const onAbort = () => controller.abort();
      o.signal?.addEventListener('abort', onAbort, { once: true });
      const t0 = now();
      let res: Response;
      try {
        res = await doFetch(url, {
          method,
          headers,
          ...(body !== undefined ? { body } : {}),
          signal: controller.signal,
          ...(opts.agent ? { dispatcher: opts.agent } : {}),
        } as RequestInit);
      } catch (e) {
        const callerAborted = o.signal?.aborted === true;
        const timedOut = controller.signal.aborted && !callerAborted;
        if (callerAborted) throw e;
        const kind = timedOut ? 'timeout' : 'network';
        if (canRetry(kind)) {
          const wait = backoffMs(attempt, retry, random);
          log.warn('http.retry', { method, url: safeUrl(url), reason: kind, attempt, wait_ms: wait });
          await sleep(wait);
          continue;
        }
        throw timedOut ? new TimeoutError(url, opts.timeoutMs, attempt) : new NetworkError(url, attempt, e);
      } finally {
        clearTimeout(timer);
        o.signal?.removeEventListener('abort', onAbort);
      }

      log.debug('http', { method, url: safeUrl(url), status: res.status, ms: now() - t0, attempt });
      if (res.ok) return { res, url };
      if (canRetry(res.status)) {
        const asked = retryAfterMs(res.headers.get('retry-after'), now());
        const wait = asked ?? backoffMs(attempt, retry, random);
        // Free the connection without waiting: awaiting cancel() can hang on a body that was never read.
        void res.body?.cancel().catch(() => undefined);
        log.warn('http.retry', { method, url: safeUrl(url), status: res.status, attempt, wait_ms: wait, retry_after: asked !== null });
        await sleep(wait);
        continue;
      }
      const text = await res.text().catch(() => '');
      throw new HttpError(res.status, text.slice(0, BODY_LIMIT), url, attempt);
    }
  }

  async function parse<T>(res: Response, url: string, schema?: ZodType<T>): Promise<T> {
    let data: unknown;
    if (res.status === 204) data = undefined;
    else if ((res.headers.get('content-type') ?? '').includes('json')) {
      const text = await res.text();
      try {
        data = text === '' ? undefined : JSON.parse(text);
      } catch {
        throw new HttpError(res.status, `JSON inválido: ${text.slice(0, 200)}`, url, 1);
      }
    } else data = await res.text();
    if (!schema) return data as T;
    const r = schema.safeParse(data);
    if (!r.success) throw new SchemaError(url, r.error);
    return r.data;
  }

  return {
    async get<T = unknown>(path: string, o: RequestOpts<T> = {}): Promise<T> {
      const { res, url } = await send('GET', path, o as RequestOpts<unknown>);
      return parse(res, url, o.schema);
    },
    async post<T = unknown>(path: string, o: PostOpts<T> = {}): Promise<T> {
      const { res, url } = await send('POST', path, o as PostOpts<unknown>);
      return parse(res, url, o.schema);
    },
    /** Like get/post, but also returns status and response headers (e.g. Portal Único's Set-Token). */
    async request<T = unknown>(method: 'GET' | 'POST', path: string, o: PostOpts<T> = {}): Promise<RawResponse<T>> {
      const { res, url } = await send(method, path, o as PostOpts<unknown>);
      return { status: res.status, headers: res.headers, data: await parse(res, url, o.schema) };
    },
    /** Streams a large file (e.g. ANTAQ zip) after the retries; the caller consumes the body. */
    async download(path: string, o: RequestOpts<never> = {}): Promise<{ stream: ReadableStream<Uint8Array>; headers: Headers }> {
      const { res, url } = await send('GET', path, { ...o, headers: { accept: '*/*', ...o.headers } });
      if (!res.body) throw new HttpError(res.status, 'resposta sem corpo', url, 1);
      return { stream: res.body, headers: res.headers };
    },
  };
}
