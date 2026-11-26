import { mean } from '../stats';
import type { ContainerRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { billedInPeriod, ddOf } from './shared';

export const meta = {
  id: 'free_time_usage',
  name: 'Uso do free time',
  unit: 'ratio',
  better: 'lower',
  target: null,
  refDate: 'fim do período de uso',
  input: 'containers',
} as const satisfies KpiMeta;

/** Mean of days used ÷ free time over the charged segments ending in the period (> 1 = free time exceeded). */
export function compute(rows: readonly ContainerRow[], opts: KpiOpts): KpiResult {
  const usage = ddOf(rows, opts)
    .flatMap(({ dd }) => billedInPeriod(dd, opts))
    .filter((s) => s.free > 0)
    .map((s) => s.used / s.free);
  return { value: mean(usage), n: usage.length };
}
