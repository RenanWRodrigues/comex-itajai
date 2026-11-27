/**
 * Anonymises recorded API responses before they become fixtures (docs/TESTING.md: fixtures are anonymised).
 * Format-preserving and deterministic: a CNPJ stays shaped like a CNPJ (so the connector's Zod schema still
 * accepts the fixture) but with other digits, and the same original always maps to the same fake value, so
 * relations inside a fixture survive. Credentials are removed outright.
 */
import { isSensitiveKey, REDACTED } from '../log';

/** FNV-1a 32-bit: small, deterministic hash for the digit stream. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Replaces every digit of `s` (from position `keep` on) with digits derived from the original. */
function scrambleDigits(s: string, keep = 0): string {
  let h = fnv1a(s);
  let out = s.slice(0, keep);
  for (const ch of s.slice(keep)) {
    if (/\d/.test(ch)) {
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
      out += String(h % 10);
    } else out += ch;
  }
  return out;
}

/** [pattern, how many leading characters to keep]. */
const DOCS: [RegExp, number][] = [
  [/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, 0], // CNPJ
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, 0], // CPF
  [/\b\d{2}BR\d{9,12}[0-9A-Z]?\b/gi, 4], // DUIMP / DU-E: keep the year and "BR"
  [/\b\d{2}\/\d{7}-\d\b/g, 3], // DI: keep the year
  [/(?<!\d|\d\.)\d{14}(?!\d|\.\d)/g, 0], // bare CNPJ
  [/(?<!\d|\d\.)\d{11}(?!\d|\.\d)/g, 0], // bare CPF
];
const EMAIL = /\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b/g;

export function anonymizeString(s: string): string {
  let out = s;
  for (const [re, keep] of DOCS) out = out.replace(re, (m) => scrambleDigits(m, keep));
  return out.replace(EMAIL, (m) => `usuario${fnv1a(m) % 1000}@exemplo.com`);
}

export type AnonymizeOpts = {
  /** Keys (case-insensitive) whose text is a person or company name: replaced by a neutral label. */
  nameKeys?: readonly string[];
};

export const NAME_PLACEHOLDER = 'NOME ANONIMIZADO';

export function anonymize<T>(value: T, opts: AnonymizeOpts = {}): T {
  const names = new Set((opts.nameKeys ?? []).map((k) => k.toLowerCase()));
  const walk = (v: unknown, key?: string): unknown => {
    if (key !== undefined && isSensitiveKey(key)) return REDACTED;
    if (typeof v === 'string') return key !== undefined && names.has(key.toLowerCase()) ? NAME_PLACEHOLDER : anonymizeString(v);
    if (typeof v === 'number' && /^\d{11}$|^\d{14}$/.test(String(v))) return Number(scrambleDigits(String(v)).replace(/^0/, '1'));
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(value) as T;
}

/** Credentials still present in a serialised fixture (should be none after anonymize). */
export function leftoverSecrets(json: string): string[] {
  const found: string[] = [];
  if (/\bBearer\s+(?!\[redacted\])[\w.~+/-]+/i.test(json)) found.push('token Bearer');
  if (/\beyJ[\w-]+\.[\w-]+\.[\w-]+/.test(json)) found.push('JWT');
  const keyRe = /"([^"]+)"\s*:\s*"([^"]*)"/g;
  for (const m of json.matchAll(keyRe)) {
    if (isSensitiveKey(m[1]!) && m[2] !== REDACTED && m[2] !== '') found.push(`campo ${m[1]}`);
  }
  return found;
}
