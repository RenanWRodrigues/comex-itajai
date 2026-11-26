import { shiftYears } from '../time';
import type { ComexRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { comexInPeriod, sum } from './shared';

export const meta = {
  id: 'volume_price_split',
  name: 'Decomposição preço × volume',
  unit: 'usd',
  better: 'higher',
  target: null,
  refDate: 'year_month',
  input: 'comex',
} as const satisfies KpiMeta;

export type SplitDetail = { volume: number; price: number; fob0: number; fob1: number; kg0: number; kg1: number };

/**
 * Change in value against the same period one year earlier, split as
 * Δvalue = Δvolume × price₀ + Δprice × volume₁ (exact: the two parts always add up to Δvalue).
 * Price is the weighted average US$/kg, so a product-mix change shows up in the price part. Null without kg.
 */
export function compute(rows: readonly ComexRow[], opts: KpiOpts): KpiResult<SplitDetail> {
  const cur = comexInPeriod(rows, opts.from, opts.to);
  const prev = comexInPeriod(rows, shiftYears(opts.from, -1), shiftYears(opts.to, -1));
  const fob1 = sum(cur, (r) => r.fob_usd);
  const kg1 = sum(cur, (r) => r.kg);
  const fob0 = sum(prev, (r) => r.fob_usd);
  const kg0 = sum(prev, (r) => r.kg);
  if (kg0 <= 0 || kg1 <= 0) return { value: null, n: cur.length };
  const p0 = fob0 / kg0;
  const p1 = fob1 / kg1;
  const volume = (kg1 - kg0) * p0;
  const price = (p1 - p0) * kg1;
  return { value: fob1 - fob0, n: cur.length, detail: { volume, price, fob0, fob1, kg0, kg1 } };
}
