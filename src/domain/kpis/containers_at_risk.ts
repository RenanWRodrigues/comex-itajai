import type { ContainerRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { ddOf } from './shared';

export const meta = {
  id: 'containers_at_risk',
  name: 'Contêineres em risco',
  unit: 'count',
  better: 'lower',
  target: null,
  refDate: 'hoje (contêineres em aberto)',
  input: 'containers',
} as const satisfies KpiMeta;

/**
 * Open containers (discharged, empty not returned) whose ticking free time has ≤ threshold days left, including
 * already exceeded ones. A snapshot of today: the period does not apply. `n` = open containers.
 */
export function compute(rows: readonly ContainerRow[], opts: KpiOpts): KpiResult<{ exceeded: number }> {
  const open = ddOf(rows, opts).filter(({ dd }) => dd.open);
  const risk = open.filter(({ dd }) => dd.atRisk);
  return {
    value: risk.length,
    n: open.length,
    detail: { exceeded: risk.filter(({ dd }) => dd.remaining! < 0).length },
  };
}
