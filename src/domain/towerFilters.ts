/**
 * Filters of the control tower page (/) as they live in the URL: `?flow=&period=&carrier=` (defaults omitted).
 * Pure, shared by the Server Component, the client view and GET /api/torre.
 */
import type { Flow, LocalDate } from './types';

export const TOWER_PERIODS = [30, 90, 180] as const;
export type TowerPeriod = (typeof TOWER_PERIODS)[number];
export type TowerFilters = { flow: Flow | 'all'; period: TowerPeriod; carrier: string | null };

export const DEFAULT_TOWER_FILTERS: TowerFilters = { flow: 'all', period: 90, carrier: null };

/** `?flow=&period=&carrier=` → filters; anything invalid falls back to the default (a page never fails on a URL). */
export function towerFiltersFrom(params: Record<string, string | string[] | undefined>, carrierIds: readonly string[] = []): TowerFilters {
  const one = (k: string) => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const flow = one('flow');
  const period = Number(one('period'));
  const carrier = one('carrier');
  return {
    flow: flow === 'import' || flow === 'export' ? flow : 'all',
    period: (TOWER_PERIODS as readonly number[]).includes(period) ? (period as TowerPeriod) : 90,
    carrier: carrier && (!carrierIds.length || carrierIds.includes(carrier)) && /^[\w-]{1,40}$/.test(carrier) ? carrier : null,
  };
}

/** Filters → query string for the URL and /api/torre (defaults omitted). */
export function towerQuery(f: TowerFilters): string {
  const p = new URLSearchParams();
  if (f.flow !== 'all') p.set('flow', f.flow);
  if (f.period !== 90) p.set('period', String(f.period));
  if (f.carrier) p.set('carrier', f.carrier);
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** First day of the month `months` months before the month of `d` ("2026-11-24", 5 → "2026-06-01"). */
export function firstOfMonthBack(d: LocalDate, months: number): LocalDate {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7)) - 1 - months;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}-01`;
}
