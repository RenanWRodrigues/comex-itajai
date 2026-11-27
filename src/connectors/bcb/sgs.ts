/**
 * SGS (Sistema Gerenciador de Séries Temporais). Daily series accept at most 10 years per query, so longer periods
 * are split; the `/ultimos/N` shortcut returns at most 20 values and is never used for ranges.
 */
import { addDaysLocal, shiftYears } from '@/domain/time';
import type { LocalDate } from '@/domain/types';

export const MAX_YEARS = 10;
export const ULTIMOS_MAX = 20;

/** [from, to] windows of at most 10 years (each ends the day before the 10th anniversary of its start). */
export function splitWindows(from: LocalDate, to: LocalDate): [LocalDate, LocalDate][] {
  if (from > to) throw new RangeError('Período invertido.');
  const out: [LocalDate, LocalDate][] = [];
  let start = from;
  while (start <= to) {
    const limit = addDaysLocal(shiftYears(start, MAX_YEARS), -1);
    const end = limit < to ? limit : to;
    out.push([start, end]);
    start = addDaysLocal(end, 1);
  }
  return out;
}

/** "2026-11-24" → "24/11/2026". */
export function sgsDate(d: LocalDate): string {
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
}

/** "24/11/2026" → "2026-11-24". */
export function fromSgsDate(d: string): LocalDate {
  const [day, m, y] = d.split('/');
  return `${y}-${m}-${day}`;
}

export type SeriesPoint = { date: LocalDate; value: number };

export function toPoints(raw: readonly { data: string; valor: string }[]): SeriesPoint[] {
  return raw.flatMap((p) => {
    // SGS sends plain decimals with a dot ("5.8889"); anything else (empty, "-") is skipped.
    const value = /^-?\d+(\.\d+)?$/.test(p.valor.trim()) ? Number(p.valor) : null;
    return value === null ? [] : [{ date: fromSgsDate(p.data), value }];
  });
}

export function assertUltimos(n: number): void {
  if (!Number.isInteger(n) || n < 1 || n > ULTIMOS_MAX) throw new RangeError(`/ultimos/N aceita no máximo ${ULTIMOS_MAX} valores.`);
}
