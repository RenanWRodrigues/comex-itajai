import type { ContainerRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { billedInPeriod, ddOf } from './shared';

export const meta = {
  id: 'dd_days',
  name: 'Dias de D&D',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'fim do período de uso',
  input: 'containers',
} as const satisfies KpiMeta;

/**
 * Sum of excess days of the charged segments ending in the period. Open segments end "today" (provisional) and
 * are reported apart in `detail.provisional`.
 */
export function compute(rows: readonly ContainerRow[], opts: KpiOpts): KpiResult<{ final: number; provisional: number }> {
  let final = 0;
  let provisional = 0;
  let n = 0;
  for (const { dd } of ddOf(rows, opts)) {
    const segs = billedInPeriod(dd, opts);
    if (segs.length) n++;
    for (const s of segs) {
      if (s.open) provisional += s.excess;
      else final += s.excess;
    }
  }
  return { value: n ? final + provisional : null, n, detail: { final, provisional } };
}
