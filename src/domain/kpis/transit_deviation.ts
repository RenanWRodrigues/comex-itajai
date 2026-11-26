import type { KpiMeta, KpiOpts, ShipmentRow } from '../types';
import { durationKpi } from './shared';

export const meta = {
  id: 'transit_deviation',
  name: 'Desvio de trânsito',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'ata',
  input: 'shipments',
} as const satisfies KpiMeta;

/** transit_real − contract_transit_days (positive = slower than contracted). Rows without contract count as missing. */
export const compute = (rows: readonly ShipmentRow[], opts: KpiOpts) =>
  durationKpi(
    rows,
    (r) => r.atd,
    (r) => r.ata,
    opts,
    (days, r) => (r.contract_transit_days === null ? null : days - r.contract_transit_days),
  );
