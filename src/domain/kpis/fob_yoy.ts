import { ratio } from '../stats';
import { shiftYears } from '../time';
import type { ComexRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { comexInPeriod, sum } from './shared';

export const meta = {
  id: 'fob_yoy',
  name: 'Variação anual do FOB',
  unit: 'pct_change',
  better: 'higher',
  target: null,
  refDate: 'year_month',
  input: 'comex',
} as const satisfies KpiMeta;

/** fob(period) ÷ fob(same period one year earlier) − 1. The rows must include the previous year. */
export function compute(rows: readonly ComexRow[], opts: KpiOpts): KpiResult<{ current: number; previous: number }> {
  const cur = comexInPeriod(rows, opts.from, opts.to);
  const prev = comexInPeriod(rows, shiftYears(opts.from, -1), shiftYears(opts.to, -1));
  const current = sum(cur, (r) => r.fob_usd);
  const previous = sum(prev, (r) => r.fob_usd);
  const r = ratio(current, previous);
  return { value: r === null ? null : r - 1, n: cur.length, detail: { current, previous } };
}
