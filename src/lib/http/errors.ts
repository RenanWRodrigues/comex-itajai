/**
 * Typed errors of the HTTP client. Messages are in pt-BR and never carry headers or credentials;
 * URLs are shown without the query string (it may hold tokens or document numbers).
 */
import type { ZodError } from 'zod';

/** URL without query string or fragment, for messages and logs. */
export function safeUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url.split(/[?#]/)[0] ?? url;
  }
}

export class HttpError extends Error {
  override readonly name = 'HttpError';
  constructor(
    readonly status: number,
    /** Response body (text, truncated to 2 KB) — redact before logging. */
    readonly body: string,
    readonly url: string,
    readonly attempts: number,
  ) {
    super(`HTTP ${status} em ${safeUrl(url)} após ${attempts} tentativa(s)`);
  }
}

export class TimeoutError extends Error {
  override readonly name = 'TimeoutError';
  constructor(
    readonly url: string,
    readonly timeoutMs: number,
    readonly attempts: number,
  ) {
    super(`Timeout de ${timeoutMs} ms em ${safeUrl(url)} após ${attempts} tentativa(s)`);
  }
}

export class NetworkError extends Error {
  override readonly name = 'NetworkError';
  constructor(
    readonly url: string,
    readonly attempts: number,
    cause: unknown,
  ) {
    super(`Falha de rede em ${safeUrl(url)} após ${attempts} tentativa(s)`, { cause });
  }
}

/** The response arrived but does not match the expected Zod schema (the source changed its format). */
export class SchemaError extends Error {
  override readonly name = 'SchemaError';
  readonly issues: { path: string; message: string }[];
  constructor(
    readonly url: string,
    error: ZodError,
  ) {
    const issues = error.issues.slice(0, 10).map((i) => ({ path: i.path.join('.'), message: i.message }));
    super(
      `Resposta de ${safeUrl(url)} fora do schema esperado: ${issues.map((i) => `${i.path || '(raiz)'}: ${i.message}`).join('; ')}`,
    );
    this.issues = issues;
  }
}
