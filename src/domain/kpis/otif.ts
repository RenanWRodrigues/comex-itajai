import { ratio } from '../stats';
import type { KpiMeta, KpiOpts, KpiResult, ShipmentRow } from '../types';
import { deliveredInPeriod, onTime } from './otd';

export const meta = {
  id: 'otif',
  name: 'OTIF',
  unit: 'pct',
  better: 'higher',
  target: 0.95,
  refDate: 'promised_date',
  input: 'shipments',
} as const satisfies KpiMeta;

const inFull = (r: ShipmentRow) => r.qty_delivered! >= r.qty_ordered!;

/** OTIF = on time AND qty_delivered ≥ qty_ordered ÷ delivered with promised date and both quantities. */
export function compute(rows: readonly ShipmentRow[], opts: KpiOpts): KpiResult<{ on_time: number; in_full: number }> {
  const base = deliveredInPeriod(rows, opts).filter((r) => r.qty_ordered !== null && r.qty_delivered !== null);
  const ok = base.filter((r) => onTime(r) && inFull(r)).length;
  return {
    value: ratio(ok, base.length),
    n: base.length,
    detail: { on_time: base.filter(onTime).length, in_full: base.filter(inFull).length },
  };
}
