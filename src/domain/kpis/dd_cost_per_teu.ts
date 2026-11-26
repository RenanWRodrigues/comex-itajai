import { teuOf } from '../demurrage';
import { ratio } from '../stats';
import type { ContainerRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { compute as ddCost } from './dd_cost';
import { billedInPeriod, ddOf } from './shared';

export const meta = {
  id: 'dd_cost_per_teu',
  name: 'Custo D&D por TEU',
  unit: 'usd',
  better: 'lower',
  target: null,
  refDate: 'fim do período de uso',
  input: 'containers',
} as const satisfies KpiMeta;

/**
 * dd_cost ÷ TEUs of the containers with a charged segment ending in the period (including those that cost 0).
 * TEU by container type: 20' = 1, 40'/45' = 2.
 */
export function compute(rows: readonly ContainerRow[], opts: KpiOpts): KpiResult<{ teus: number; cost_usd: number }> {
  const teus = ddOf(rows, opts)
    .filter(({ dd }) => billedInPeriod(dd, opts).length > 0)
    .reduce((a, { row }) => a + teuOf(row.type), 0);
  const cost = ddCost(rows, opts).value ?? 0;
  return { value: ratio(cost, teus), n: teus, detail: { teus, cost_usd: cost } };
}
