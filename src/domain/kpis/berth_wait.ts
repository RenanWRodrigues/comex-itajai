import type { KpiMeta, KpiOpts, PortCallRow } from '../types';
import { durationKpi } from './shared';

export const meta = {
  id: 'berth_wait',
  name: 'Espera para atracação',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'berthed_at',
  input: 'port_calls',
} as const satisfies KpiMeta;

/** berthed_at − arrival (ATA) per vessel call (ANTAQ or terminal events). */
export const compute = (rows: readonly PortCallRow[], opts: KpiOpts) =>
  durationKpi(rows, (r) => r.arrived_at, (r) => r.berthed_at, opts);
