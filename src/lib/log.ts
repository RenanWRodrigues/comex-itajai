/**
 * Structured logger (one JSON object per line) with redaction (docs/SECURITY.md "Logs"). Everything written goes
 * through `redact()`: sensitive keys (Authorization, X-CSRF-Token, Set-Token, cookies, passwords…) are replaced,
 * and document numbers or credentials found inside any string are masked — so an error message that quotes a CNPJ
 * or a DUIMP number is masked too. Use this instead of console.log (eslint no-console).
 */

export const REDACTED = '[redacted]';

/** Keys whose value is always hidden (compared lower-case). */
const SENSITIVE_KEYS = new Set([
  'authorization',
  'proxy-authorization',
  'x-csrf-token',
  'set-token',
  'cookie',
  'set-cookie',
  'password',
  'senha',
  'passphrase',
  'secret',
  'api_key',
  'apikey',
  'x-api-key',
  'pfx',
  'p12',
  'certificate',
  'private_key',
  'database_url',
]);
const SENSITIVE_PARTS = ['token', 'password', 'secret', 'senha', 'passphrase'];

export function isSensitiveKey(key: string): boolean {
  const k = key.toLowerCase();
  return SENSITIVE_KEYS.has(k) || SENSITIVE_PARTS.some((p) => k.includes(p));
}

/** [pattern, replacement] applied to every string, most specific first. */
const PATTERNS: [RegExp, string][] = [
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@]+@/gi, `$1${REDACTED}@`], // user:password@ in URLs
  [/\bBearer\s+[\w.~+/-]+=*/gi, `Bearer ${REDACTED}`],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[jwt]'],
  [/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[cnpj]'],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[cpf]'],
  [/\b\d{2}BR\d{9,12}[0-9A-Z]?\b/gi, '[declaração]'], // DUIMP (26BR00001234567) and DU-E, check char included
  [/\b\d{2}\/\d{7}-\d\b/g, '[declaração]'], // DI 26/1234567-8
  // Bare digits: not when part of a longer number or a decimal ("12345678909.5"), but yes before a full stop.
  [/(?<!\d|\d\.)\d{14}(?!\d|\.\d)/g, '[cnpj]'],
  [/(?<!\d|\d\.)\d{11}(?!\d|\.\d)/g, '[cpf]'],
];

export function redactString(s: string): string {
  let out = s;
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return out;
}

/** Deep copy with secrets and document numbers masked. Handles Errors, Headers, Maps, arrays and cycles. */
export function redact(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'bigint') {
    return /^\d{11}$|^\d{14}$/.test(String(value)) ? redactString(String(value)) : value;
  }
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    const err = value as Error & { cause?: unknown; status?: unknown };
    return {
      name: err.name,
      message: redactString(err.message),
      ...(err.status !== undefined ? { status: err.status } : {}),
      ...(err.cause !== undefined ? { cause: redact(err.cause, seen) } : {}),
    };
  }
  if (typeof Headers !== 'undefined' && value instanceof Headers) {
    return redact(Object.fromEntries(value.entries()), seen);
  }
  if (value instanceof Map) return redact(Object.fromEntries(value), seen);
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = isSensitiveKey(k) ? REDACTED : redact(v, seen);
  return out;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';
const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

export type Logger = {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
  child(fields: Record<string, unknown>): Logger;
};

export type LoggerOpts = {
  level?: LogLevel;
  /** Where lines go (default: stdout, stderr for warn/error). */
  sink?: (line: string, level: Exclude<LogLevel, 'silent'>) => void;
  now?: () => Date;
  base?: Record<string, unknown>;
};

function defaultLevel(env: Record<string, string | undefined> = process.env): LogLevel {
  const l = env.LOG_LEVEL as LogLevel | undefined;
  if (l && l in ORDER) return l;
  return env.NODE_ENV === 'test' ? 'silent' : 'info';
}

const defaultSink: NonNullable<LoggerOpts['sink']> = (line, level) => {
  (level === 'warn' || level === 'error' ? process.stderr : process.stdout).write(`${line}\n`);
};

export function createLogger(opts: LoggerOpts = {}): Logger {
  const level = opts.level ?? defaultLevel();
  const sink = opts.sink ?? defaultSink;
  const now = opts.now ?? (() => new Date());
  const base = opts.base ?? {};
  const write = (l: Exclude<LogLevel, 'silent'>, msg: string, fields: Record<string, unknown> = {}) => {
    if (ORDER[l] < ORDER[level]) return;
    const entry = redact({ ...base, ...fields }) as Record<string, unknown>;
    sink(JSON.stringify({ ts: now().toISOString(), level: l, msg: redactString(msg), ...entry }), l);
  };
  return {
    debug: (m, f) => write('debug', m, f),
    info: (m, f) => write('info', m, f),
    warn: (m, f) => write('warn', m, f),
    error: (m, f) => write('error', m, f),
    child: (fields) => createLogger({ ...opts, level, sink, now, base: { ...base, ...fields } }),
  };
}

/** Process-wide logger (level from LOG_LEVEL; silent in tests). */
export const log = createLogger();
