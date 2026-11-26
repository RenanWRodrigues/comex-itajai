import { ratio } from '../stats';
import { inPeriod } from '../time';
import type { KpiMeta, KpiOpts, KpiResult, ShipmentRow } from '../types';

export const meta = {
  id: 'rollover_rate',
  name: 'Taxa de rolagem',
  unit: 'pct',
  better: 'lower',
  target: 0.05,
  refDate: 'etd',
  input: 'shipments',
} as const satisfies KpiMeta;

/** Bookings with rolled = true ÷ bookings, by ETD in the period. */
export function compute(rows: readonly ShipmentRow[], opts: KpiOpts): KpiResult<{ rolled: number }> {
  const base = rows.filter((r) => inPeriod(r.etd, opts.from, opts.to));
  const rolled = base.filter((r) => r.rolled).length;
  return { value: ratio(rolled, base.length), n: base.length, detail: { rolled } };
}
