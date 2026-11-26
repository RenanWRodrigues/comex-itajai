import { ratio } from '../stats';
import type { ComexRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { comexInPeriod, sum } from './shared';

export const meta = {
  id: 'freight_share',
  name: 'Frete sobre FOB',
  unit: 'ratio',
  better: 'lower',
  target: null,
  refDate: 'year_month',
  input: 'comex',
} as const satisfies KpiMeta;

/** Σ freight_usd ÷ Σ fob_usd of the IMPORT rows that report freight (exports have no freight in Comex Stat). */
export function compute(rows: readonly ComexRow[], opts: KpiOpts): KpiResult {
  const base = comexInPeriod(rows, opts.from, opts.to).filter(
    (r) => r.flow === 'import' && r.freight_usd !== null && r.freight_usd !== undefined,
  );
  return {
    value: ratio(
      sum(base, (r) => r.freight_usd!),
      sum(base, (r) => r.fob_usd),
    ),
    n: base.length,
  };
}
