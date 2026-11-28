/**
 * Pure helpers shared by the 2D charts (no React, no DOM): tick density by width, dates on the time axis,
 * base 100 and the text summaries used as `aria-label`.
 */
import { fmtDate, fmtDec } from '@/domain/format';

/** Below this width charts use fewer ticks (prompt 14). */
export const COMPACT_WIDTH = 520;

export function tickCount(width: number, axis: 'x' | 'y'): number {
  const compact = width < COMPACT_WIDTH;
  if (axis === 'x') return compact ? 3 : 6;
  return compact ? 3 : 5;
}

/** "2026-11-24" or "2026-11" (month = its 1st day) → epoch ms at noon in São Paulo (never shifts the day). */
export function toTime(d: string): number {
  const day = /^\d{4}-\d{2}$/.test(d) ? `${d}-01` : d;
  const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T12:00:00-03:00` : day);
  if (Number.isNaN(ms)) throw new Error(`data inválida no gráfico: ${d}`);
  return ms;
}

const MONTH = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'America/Sao_Paulo' });
const DAY = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Tick label: "nov/26" when the axis spans more than ~3 months, "24/11" otherwise. */
export function timeTickFormat(spanMs: number): (ms: number) => string {
  if (spanMs > 95 * 86_400_000) return (ms) => MONTH.format(ms).replace('. de ', '/').replace(' de ', '/').replace('.', '');
  return (ms) => DAY.format(ms);
}

export type Point = readonly [string, number | null];

/** Each value ÷ the first non-null value × 100 (null stays null; a series starting at 0 cannot be rebased). */
export function rebase100(points: readonly Point[]): Point[] {
  const base = points.find(([, v]) => v !== null && v !== 0)?.[1] ?? null;
  return points.map(([d, v]) => [d, v === null || base === null ? null : (v / base) * 100] as const);
}

/** Index of the value nearest to x in a sorted list (ties go to the earlier one). -1 for an empty list. */
export function nearestIndex(sorted: readonly number[], x: number): number {
  if (!sorted.length) return -1;
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && x - sorted[lo - 1]! <= sorted[lo]! - x) return lo - 1;
  return lo;
}

const dateLabel = (d: string) => (/^\d{4}-\d{2}$/.test(d) ? `${d.slice(5, 7)}/${d.slice(0, 4)}` : fmtDate(d));

/** "USD/BRL: de 5,20 (01/10/2026) a 5,60 (01/11/2026), mínimo 5,20 e máximo 5,60". */
export function summarizeSeries(name: string, points: readonly Point[], format: (v: number) => string = (v) => fmtDec(v, 2)): string {
  const valid = points.filter((p): p is readonly [string, number] => p[1] !== null);
  if (!valid.length) return `${name}: sem dados`;
  const first = valid[0]!;
  const last = valid.at(-1)!;
  const values = valid.map(([, v]) => v);
  if (valid.length === 1) return `${name}: ${format(first[1])} (${dateLabel(first[0])})`;
  return `${name}: de ${format(first[1])} (${dateLabel(first[0])}) a ${format(last[1])} (${dateLabel(last[0])}), mínimo ${format(Math.min(...values))} e máximo ${format(Math.max(...values))}`;
}

/** Series colour slot by order (cyan, violet, pink, gold): CSS classes s0…s3 in charts.module.css. */
export const SERIES_SLOTS = 4;
