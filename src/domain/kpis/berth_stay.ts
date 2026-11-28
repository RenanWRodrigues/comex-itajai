import type { KpiMeta, KpiOpts, PortCallRow } from '../types';
import { durationKpi } from './shared';

export const meta = {
  id: 'berth_stay',
  name: 'Tempo atracado',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'unberthed_at',
  input: 'port_calls',
} as const satisfies KpiMeta;

/** unberthed_at − berthed_at per vessel call (ANTAQ): time at the berth, by the end of the interval. */
export const compute = (rows: readonly PortCallRow[], opts: KpiOpts) =>
  durationKpi(rows, (r) => r.berthed_at, (r) => r.unberthed_at, opts);
