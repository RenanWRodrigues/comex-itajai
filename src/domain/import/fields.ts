/**
 * Cell converters for the CSV uploads (data/templates/LEIA-ME.md): Brazilian dates in Brasília time, decimal comma,
 * booleans in Portuguese, tariff bands. Each returns the value or a pt-BR error. Text cells are neutralised against
 * spreadsheet formula injection (CSV/"formula" injection: a cell starting with = + - @ tab or CR becomes plain text).
 */
import { fromZonedTime } from 'date-fns-tz';
import { TIME_ZONE } from '../time';
import type { Instant, LocalDate, TariffTier } from '../types';

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });
const fail = (error: string): Parsed<never> => ({ ok: false, error });

/** Prefixes a formula-looking cell with an apostrophe, so no spreadsheet will ever evaluate it. */
export function neutralize(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function text(raw: string): Parsed<string | null> {
  const v = raw.trim();
  return ok(v === '' ? null : neutralize(v));
}

const DATE_BR = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DATETIME_BR = /^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;
const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

function realDate(y: number, m: number, d: number): boolean {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** "24/11/2026" or "2026-11-24" → local date. */
export function localDateCell(raw: string): Parsed<LocalDate | null> {
  const v = raw.trim();
  if (v === '') return ok(null);
  const br = DATE_BR.exec(v);
  const iso = DATE_ISO.exec(v);
  const [y, m, d] = br ? [br[3], br[2], br[1]] : iso ? [iso[1], iso[2], iso[3]] : [];
  if (!y || !realDate(Number(y), Number(m), Number(d))) return fail(`data inválida "${v}" (use dd/mm/aaaa)`);
  return ok(`${y}-${m}-${d}`);
}

/**
 * "24/11/2026 14:30" (Brasília time, also with seconds) or ISO with offset → instant. A Brasília wall-clock time is
 * converted with the time zone rules of that day (handles the old daylight-saving years).
 */
export function instantCell(raw: string): Parsed<Instant | null> {
  const v = raw.trim();
  if (v === '') return ok(null);
  if (DATETIME_ISO.test(v)) {
    const ms = Date.parse(v.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    return Number.isNaN(ms) ? fail(`data e hora inválida "${v}"`) : ok(new Date(ms).toISOString());
  }
  const m = DATETIME_BR.exec(v);
  if (!m || !realDate(Number(m[3]), Number(m[2]), Number(m[1])) || Number(m[4]) > 23 || Number(m[5]) > 59 || Number(m[6] ?? 0) > 59) {
    return fail(`data e hora inválida "${v}" (use dd/mm/aaaa hh:mm)`);
  }
  const wall = `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] ?? '00'}`;
  return ok(fromZonedTime(wall, TIME_ZONE).toISOString());
}

/** "2,5" / "1.234,56" / "120.00" / "1.234" (thousands) → number. */
export function numberCell(raw: string): Parsed<number | null> {
  const v = raw.trim().replace(/\s/g, '');
  if (v === '') return ok(null);
  let normal: string;
  if (v.includes(',')) normal = v.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(v)) normal = v.replace(/\./g, '');
  else normal = v;
  if (!/^-?\d+(\.\d+)?$/.test(normal)) return fail(`número inválido "${raw.trim()}"`);
  return ok(Number(normal));
}

export function intCell(raw: string): Parsed<number | null> {
  const n = numberCell(raw);
  if (!n.ok || n.value === null) return n;
  return Number.isInteger(n.value) ? n : fail(`número inteiro esperado, recebido "${raw.trim()}"`);
}

/** Money in units ("420,00") → integer cents. */
export function centsCell(raw: string): Parsed<number | null> {
  const n = numberCell(raw);
  if (!n.ok || n.value === null) return n;
  if (n.value < 0) return fail(`valor negativo "${raw.trim()}"`);
  return ok(Math.round(n.value * 100));
}

export function boolCell(raw: string): Parsed<boolean | null> {
  const v = raw.trim().toLowerCase();
  if (v === '') return ok(null);
  if (['true', 'sim', 's', '1', 'verdadeiro'].includes(v)) return ok(true);
  if (['false', 'nao', 'não', 'n', '0', 'falso'].includes(v)) return ok(false);
  return fail(`valor "${raw.trim()}" não é sim/não`);
}

export function enumCell<T extends string>(raw: string, allowed: readonly T[], label: string): Parsed<T | null> {
  const v = raw.trim();
  if (v === '') return ok(null);
  const hit = allowed.find((a) => a.toLowerCase() === v.toLowerCase());
  return hit ? ok(hit) : fail(`${label} "${v}" inválido (use ${allowed.join(', ')})`);
}

/**
 * Tariff bands "1-5:120.00|6+:180.00" (per day, in the contract currency) → bands in cents. "6+" = from day 6 on.
 */
export function tiersCell(raw: string): Parsed<TariffTier[] | null> {
  const v = raw.trim();
  if (v === '') return ok(null);
  const tiers: TariffTier[] = [];
  for (const part of v.split('|')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)|(\+))\s*:\s*(.+?)\s*$/.exec(part);
    if (!m) return fail(`faixa de tarifa inválida "${part.trim()}" (use 1-5:120,00|6+:180,00)`);
    const rate = centsCell(m[4]!);
    if (!rate.ok || rate.value === null) return fail(`tarifa inválida em "${part.trim()}"`);
    tiers.push({ from: Number(m[1]), to: m[3] ? null : Number(m[2]), rate_cents: rate.value });
  }
  return ok(tiers);
}
