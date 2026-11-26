import type { KpiMeta, KpiOpts, ShipmentRow } from '../types';
import { durationKpi } from './shared';

export const meta = {
  id: 'transit_real',
  name: 'Trânsito real',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'ata',
  input: 'shipments',
} as const satisfies KpiMeta;

/** ata − atd in days (mean, p90). */
export const compute = (rows: readonly ShipmentRow[], opts: KpiOpts) =>
  durationKpi(rows, (r) => r.atd, (r) => r.ata, opts);
