import { ratio } from '../stats';
import { hoursBetween, inPeriod } from '../time';
import type { KpiMeta, KpiOpts, KpiResult, ShipmentRow } from '../types';

export const meta = {
  id: 'schedule_reliability',
  name: 'Pontualidade do armador',
  unit: 'pct',
  better: 'higher',
  target: 0.85,
  refDate: 'ata',
  input: 'shipments',
} as const satisfies KpiMeta;

export const TOLERANCE_HOURS = 24;

/**
 * Vessel calls with ata ≤ eta_initial + 24 h ÷ calls with ata and eta_initial. Bookings on the same
 * `vessel_voyage` are one call (the earliest first-ETA informed wins); without it each booking is one call.
 */
export function compute(rows: readonly ShipmentRow[], opts: KpiOpts): KpiResult<{ on_time: number }> {
  const calls = new Map<string, { eta: string; ata: string }>();
  for (const r of rows) {
    if (!r.ata || !r.eta_initial || !inPeriod(r.ata, opts.from, opts.to)) continue;
    const key = r.vessel_voyage ? `v:${r.vessel_voyage}` : `s:${r.id}`;
    const prev = calls.get(key);
    if (!prev || Date.parse(r.eta_initial) < Date.parse(prev.eta)) calls.set(key, { eta: r.eta_initial, ata: r.ata });
  }
  const list = [...calls.values()];
  const ok = list.filter((c) => hoursBetween(c.eta, c.ata) <= TOLERANCE_HOURS).length;
  return { value: ratio(ok, list.length), n: list.length, detail: { on_time: ok } };
}
