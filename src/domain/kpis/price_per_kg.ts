import { ratio } from '../stats';
import type { ComexRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { comexInPeriod, sum } from './shared';

export const meta = {
  id: 'price_per_kg',
  name: 'Preço médio',
  unit: 'usd_per_kg',
  better: 'higher',
  target: null,
  refDate: 'year_month',
  input: 'comex',
} as const satisfies KpiMeta;

/** Σ fob_usd ÷ Σ kg (weighted average price, US$/kg). */
export function compute(rows: readonly ComexRow[], opts: KpiOpts): KpiResult {
  const base = comexInPeriod(rows, opts.from, opts.to);
  return {
    value: ratio(
      sum(base, (r) => r.fob_usd),
      sum(base, (r) => r.kg),
    ),
    n: base.length,
  };
}
