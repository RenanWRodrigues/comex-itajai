/**
 * pt-BR number/date formatting for the dashboards (docs/DESIGN_SYSTEM.md "Textos").
 * Presentation only: KPIs keep full precision and are rounded here (docs/KPIS.md).
 * Money formatters take amounts in currency UNITS (dollars/reais), not cents — divide stored cents by 100 first.
 */
import { formatInTimeZone } from 'date-fns-tz';
import { TIME_ZONE } from './time';

export { TIME_ZONE };
export const DASH = '—';

type Num = number | null | undefined;

const isNum = (v: Num): v is number => typeof v === 'number' && Number.isFinite(v);

const nf = (digits: number) =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function fmtDec(v: Num, digits = 1): string {
  return isNum(v) ? nf(digits).format(v) : DASH;
}

export function fmtInt(v: Num): string {
  return fmtDec(v, 0);
}

/** Ratio (0–1) → "77,1%". */
export function fmtPct(v: Num, digits = 1): string {
  return isNum(v) ? `${nf(digits).format(v * 100)}%` : DASH;
}

/** Days with one decimal: "2,3 dias", "1,0 dia". */
export function fmtDays(v: Num): string {
  if (!isNum(v)) return DASH;
  const text = nf(1).format(v);
  return `${text} ${text === '1,0' ? 'dia' : 'dias'}`;
}

type Scale = { div: number; suffix: string };
const MIL: Scale = { div: 1e3, suffix: 'mil' };
const MI: Scale = { div: 1e6, suffix: 'mi' };
const BI: Scale = { div: 1e9, suffix: 'bi' };
const NEXT = new Map<Scale, Scale>([
  [MIL, MI],
  [MI, BI],
]);

/**
 * Compact money. `pick` chooses the scale from the absolute value and `digits` the decimals for that scaled value.
 * If rounding reaches 1.000 of a scale (999.600 → "1.000 mil"), it moves up one scale ("1,0 mi").
 */
function compactMoney(
  v: Num,
  symbol: string,
  pick: (abs: number) => Scale | null,
  digits: (scaled: number, s: Scale) => number,
) {
  if (!isNum(v)) return DASH;
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  let scale = pick(abs);
  if (!scale) return `${sign}${symbol} ${nf(0).format(abs)}`;
  let scaled = abs / scale.div;
  let d = digits(scaled, scale);
  const next = NEXT.get(scale);
  if (next && Number(scaled.toFixed(d)) >= 1000) {
    scale = next;
    scaled = abs / scale.div;
    d = digits(scaled, scale);
  }
  return `${sign}${symbol} ${nf(d).format(scaled)} ${scale.suffix}`;
}

/** "US$ 82 mil", "US$ 8,2 mil", "US$ 1,3 mi", "US$ 3,4 bi" (1 decimal below 10 of the scale). */
export function fmtUsd(v: Num): string {
  return compactMoney(
    v,
    'US$',
    (abs) => (abs >= 1e9 ? BI : abs >= 1e6 ? MI : abs >= 1e3 ? MIL : null),
    (scaled) => (scaled < 10 ? 1 : 0),
  );
}

/** "R$ 82 mil" below R$ 100 mil; from there millions with 2 decimals ("R$ 0,47 mi"), as in the design reference. */
export function fmtBrl(v: Num): string {
  return compactMoney(
    v,
    'R$',
    (abs) => (abs >= 1e9 ? BI : abs >= 1e5 ? MI : abs >= 1e3 ? MIL : null),
    (scaled, s) => (s === MIL ? (scaled < 10 ? 1 : 0) : 2),
  );
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** dd/MM/yyyy. Date-only strings are calendar dates (never shifted); instants are shown in São Paulo time. */
export function fmtDate(v: string | Date | null | undefined): string {
  if (v == null) return DASH;
  if (typeof v === 'string') {
    const m = DATE_ONLY.exec(v);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }
  const d = typeof v === 'string' ? new Date(v) : v;
  return Number.isNaN(d.getTime()) ? DASH : formatInTimeZone(d, TIME_ZONE, 'dd/MM/yyyy');
}
