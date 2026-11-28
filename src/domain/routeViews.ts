/**
 * Views of the /rotas page over shipments (pure). Every ratio reuses a KPI (otd, schedule_reliability,
 * transit_deviation); grouping by carrier/route happens here, never a new formula.
 */
import { compute as otd } from './kpis/otd';
import { compute as scheduleReliability, TOLERANCE_HOURS } from './kpis/schedule_reliability';
import { durationKpi } from './kpis/shared';
import { counterpart } from './routes';
import { hoursBetween, inPeriod } from './time';
import type { KpiOpts, ShipmentRow } from './types';

type Row = ShipmentRow & { carrier_id?: string | null };

function groupBy<R>(rows: readonly R[], key: (r: R) => string | null): Map<string, R[]> {
  const m = new Map<string, R[]>();
  for (const r of rows) {
    const k = key(r);
    if (k === null) continue;
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}

export type MatrixCell = { carrier: string; port: string; otd: number | null; n: number };

/** OTD of each carrier × foreign port with deliveries in the period (cells without deliveries are omitted). */
export function carrierRouteMatrix(rows: readonly Row[], opts: KpiOpts): MatrixCell[] {
  const out: MatrixCell[] = [];
  for (const [k, list] of groupBy(rows, (r) => (r.carrier_id ? `${r.carrier_id}|${counterpart(r)}` : null))) {
    const o = otd(list, opts);
    if (!o.n) continue;
    const [carrier, port] = k.split('|') as [string, string];
    out.push({ carrier, port, otd: o.value, n: o.n });
  }
  return out.sort((a, b) => a.carrier.localeCompare(b.carrier) || a.port.localeCompare(b.port));
}

export type CarrierRank = { carrier: string; reliability: number | null; calls: number; otd: number | null; otd_n: number; teus: number };

/** Carriers by schedule reliability (calls in the period), with OTD and TEUs departed; most reliable first. */
export function carrierRanking(rows: readonly Row[], opts: KpiOpts): CarrierRank[] {
  const out: CarrierRank[] = [];
  for (const [carrier, list] of groupBy(rows, (r) => r.carrier_id ?? null)) {
    const s = scheduleReliability(list, opts);
    const o = otd(list, opts);
    out.push({
      carrier,
      reliability: s.value,
      calls: s.n,
      otd: o.value,
      otd_n: o.n,
      teus: list.filter((r) => inPeriod(r.atd, opts.from, opts.to)).reduce((a, r) => a + r.teus, 0),
    });
  }
  return out.sort((a, b) => (b.reliability ?? -1) - (a.reliability ?? -1) || a.carrier.localeCompare(b.carrier));
}

export type HistogramBin = { from: number; to: number; count: number };

/**
 * Distribution of the transit deviation (real − contracted, days) of the arrivals in the period, in bins of
 * `width` days: [from, to). Values come from the transit_deviation KPI's own selection (rows with a contract).
 */
export function deviationHistogram(rows: readonly ShipmentRow[], opts: KpiOpts, width = 1): HistogramBin[] {
  const values: number[] = [];
  durationKpi(
    rows,
    (r) => r.atd,
    (r) => r.ata,
    opts,
    (days, r) => {
      if (r.contract_transit_days === null) return null;
      values.push(days - r.contract_transit_days);
      return 0;
    },
  );
  if (!values.length) return [];
  const lo = Math.floor(Math.min(...values) / width) * width;
  const hi = Math.floor(Math.max(...values) / width) * width;
  const bins: HistogramBin[] = [];
  for (let b = lo; b <= hi + 1e-9; b += width) bins.push({ from: b, to: b + width, count: 0 });
  for (const v of values) bins[Math.min(bins.length - 1, Math.floor((v - lo) / width + 1e-9))]!.count++;
  return bins;
}

/** `booking_ref`: the (first) booking of the call — the only name of a call without vessel_voyage. */
export type LateVessel = { vessel_voyage: string | null; booking_ref: string | null; carrier: string | null; port: string; eta_initial: string; ata: string; delay_hours: number; bookings: number };

/**
 * Vessel calls that arrived more than 24 h after the first ETA (the schedule_reliability rule: one call per
 * vessel_voyage with the earliest first ETA). Most delayed first.
 */
export function lateVessels(rows: readonly Row[], opts: KpiOpts): LateVessel[] {
  const calls = new Map<string, LateVessel>();
  for (const r of rows) {
    if (!r.ata || !r.eta_initial || !inPeriod(r.ata, opts.from, opts.to)) continue;
    const key = r.vessel_voyage ? `v:${r.vessel_voyage}` : `s:${r.id}`;
    const prev = calls.get(key);
    if (!prev) {
      calls.set(key, { vessel_voyage: r.vessel_voyage ?? null, booking_ref: r.booking_ref ?? null, carrier: r.carrier_id ?? null, port: counterpart(r), eta_initial: r.eta_initial, ata: r.ata, delay_hours: 0, bookings: 1 });
      continue;
    }
    prev.bookings++;
    if (Date.parse(r.eta_initial) < Date.parse(prev.eta_initial)) {
      prev.eta_initial = r.eta_initial;
      prev.ata = r.ata;
    }
  }
  return [...calls.values()]
    .map((c) => ({ ...c, delay_hours: hoursBetween(c.eta_initial, c.ata) }))
    .filter((c) => c.delay_hours > TOLERANCE_HOURS)
    .sort((a, b) => b.delay_hours - a.delay_hours || String(a.vessel_voyage).localeCompare(String(b.vessel_voyage)));
}
