import { ratio } from '../stats';
import { inPeriod, localDate } from '../time';
import type { KpiMeta, KpiOpts, KpiResult, ShipmentRow } from '../types';

export const meta = {
  id: 'otd',
  name: 'OTD',
  unit: 'pct',
  better: 'higher',
  target: 0.95,
  refDate: 'promised_date',
  input: 'shipments',
} as const satisfies KpiMeta;

/** Delivered on or before the promised local date (a delivery at 22:00 local on the day is on time). */
export function onTime(r: ShipmentRow): boolean {
  return r.delivered_at !== null && r.promised_date !== null && localDate(r.delivered_at) <= r.promised_date;
}

/** Delivered, with a promised date in the period. */
export function deliveredInPeriod(rows: readonly ShipmentRow[], opts: KpiOpts): ShipmentRow[] {
  return rows.filter(
    (r) => r.delivered_at !== null && r.promised_date !== null && inPeriod(r.promised_date, opts.from, opts.to),
  );
}

/** OTD = delivered with local delivery date ≤ promised_date ÷ delivered with promised_date. */
export function compute(rows: readonly ShipmentRow[], opts: KpiOpts): KpiResult<{ on_time: number }> {
  const base = deliveredInPeriod(rows, opts);
  const ok = base.filter(onTime).length;
  return { value: ratio(ok, base.length), n: base.length, detail: { on_time: ok } };
}
