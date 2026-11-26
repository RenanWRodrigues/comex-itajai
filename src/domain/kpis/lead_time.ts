import type { KpiMeta, KpiOpts, ShipmentRow } from '../types';
import { durationKpi } from './shared';

export const meta = {
  id: 'lead_time',
  name: 'Lead time porta a porta',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'delivered_at',
  input: 'shipments',
} as const satisfies KpiMeta;

/** delivered_at − atd in days (mean, p90). */
export const compute = (rows: readonly ShipmentRow[], opts: KpiOpts) =>
  durationKpi(rows, (r) => r.atd, (r) => r.delivered_at, opts);
