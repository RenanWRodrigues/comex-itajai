import type { ContainerRow, KpiMeta, KpiOpts } from '../types';
import { durationKpi } from './shared';

export const meta = {
  id: 'dwell_time',
  name: 'Permanência no terminal',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'gate_out_at',
  input: 'containers',
} as const satisfies KpiMeta;

/** gate_out_at − discharged_at per container. */
export const compute = (rows: readonly ContainerRow[], opts: KpiOpts) =>
  durationKpi(rows, (r) => r.discharged_at, (r) => r.gate_out_at, opts);
