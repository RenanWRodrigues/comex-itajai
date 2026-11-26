import type { ComexRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { comexInPeriod, sum } from './shared';

export const meta = {
  id: 'fob',
  name: 'Valor FOB',
  unit: 'usd',
  better: 'higher',
  target: null,
  refDate: 'year_month',
  input: 'comex',
} as const satisfies KpiMeta;

/** Sum of fob_usd of the months in the period. */
export function compute(rows: readonly ComexRow[], opts: KpiOpts): KpiResult<{ kg: number }> {
  const base = comexInPeriod(rows, opts.from, opts.to);
  return {
    value: base.length ? sum(base, (r) => r.fob_usd) : null,
    n: base.length,
    detail: { kg: sum(base, (r) => r.kg) },
  };
}
