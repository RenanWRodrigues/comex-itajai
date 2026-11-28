/**
 * Views of the Comex Stat base for the dashboards (pure). Rows must come from ONE scope (docs/KPIS.md); ratios reuse
 * the KPI functions so a formula lives in one place.
 */
import { compute as freightShare } from './kpis/freight_share';
import { compute as pricePerKg } from './kpis/price_per_kg';
import { comexInPeriod, sum } from './kpis/shared';
import { ratio } from './stats';
import type { ComexRow, LocalDate } from './types';

export type ComexPoint = {
  ym: string;
  fob_usd: number;
  kg: number;
  /** US$/kg (price_per_kg). */
  price_per_kg: number | null;
  /** Freight ÷ FOB of the import rows that report freight (freight_share). */
  freight_share: number | null;
  rows: number;
};

/** One point per month with data, in order. */
export function comexSeries(rows: readonly ComexRow[], from: LocalDate, to: LocalDate): ComexPoint[] {
  const byMonth = new Map<string, ComexRow[]>();
  for (const r of comexInPeriod(rows, from, to)) byMonth.set(r.ym, [...(byMonth.get(r.ym) ?? []), r]);
  return [...byMonth.keys()].sort().map((ym) => {
    const list = byMonth.get(ym)!;
    const month = { from: `${ym}-01`, to: `${ym}-01` };
    return {
      ym,
      fob_usd: sum(list, (r) => r.fob_usd),
      kg: sum(list, (r) => r.kg),
      price_per_kg: pricePerKg(list, month).value,
      freight_share: freightShare(list, month).value,
      rows: list.length,
    };
  });
}

export const BREAKDOWN_KEYS = ['country_iso3', 'sh4', 'via', 'uf', 'urf', 'municipality'] as const;
export type BreakdownKey = (typeof BREAKDOWN_KEYS)[number];

export type BreakdownItem = { key: string | null; fob_usd: number; kg: number; share: number | null; price_per_kg: number | null };
export type Breakdown = { total_fob_usd: number; items: BreakdownItem[]; others: { count: number; fob_usd: number; share: number | null } };

/** FOB by `key` in the period, largest first; the tail after `limit` is summed in `others`. */
export function comexBreakdown(rows: readonly ComexRow[], key: BreakdownKey, opts: { from: LocalDate; to: LocalDate; limit: number }): Breakdown {
  const base = comexInPeriod(rows, opts.from, opts.to);
  const total = sum(base, (r) => r.fob_usd);
  const groups = new Map<string | null, ComexRow[]>();
  for (const r of base) {
    const k = r[key] ?? null;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const all = [...groups]
    .map(([k, list]) => {
      const fob = sum(list, (r) => r.fob_usd);
      return { key: k, fob_usd: fob, kg: sum(list, (r) => r.kg), share: ratio(fob, total), price_per_kg: pricePerKg(list, opts).value };
    })
    .sort((a, b) => b.fob_usd - a.fob_usd || String(a.key).localeCompare(String(b.key)));
  const tail = all.slice(opts.limit);
  const tailFob = sum(tail, (i) => i.fob_usd);
  return { total_fob_usd: total, items: all.slice(0, opts.limit), others: { count: tail.length, fob_usd: tailFob, share: tail.length ? ratio(tailFob, total) : null } };
}
