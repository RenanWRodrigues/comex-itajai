/**
 * Route aggregation for the globe and the "Desempenho por rota" table: one entry per foreign port linked to the
 * Itajaí–Navegantes complex. Reuses the KPI functions (never recomputes a formula here).
 */
import { compute as otd } from './kpis/otd';
import { compute as transitDeviation } from './kpis/transit_deviation';
import { compute as transitReal } from './kpis/transit_real';
import { mean } from './stats';
import { inPeriod } from './time';
import type { KpiOpts, ShipmentRow } from './types';

/** Home ports of the complex (UN/LOCODE). */
export const HOME_PORTS: readonly string[] = ['BRITJ', 'BRNVT'];

export type RouteAgg = {
  /** UN/LOCODE of the port at the other end (origin for imports, destination for exports). */
  port: string;
  imports: number;
  exports: number;
  /** TEUs of the shipments that departed (ATD) in the period. */
  teus: number;
  otd: number | null;
  otd_n: number;
  /** Mean real transit (ata − atd) of the arrivals in the period. */
  transit_days: number | null;
  /** Mean contracted transit of the same arrivals that have a contract. */
  contract_days: number | null;
  /** Mean of (real − contracted). */
  deviation_days: number | null;
  transit_n: number;
};

/** The foreign end of a shipment: origin for imports, destination for exports. */
export function counterpart(r: ShipmentRow): string {
  return r.flow === 'import' ? r.origin_locode : r.dest_locode;
}

export function aggregateRoutes(rows: readonly ShipmentRow[], opts: KpiOpts): RouteAgg[] {
  const groups = new Map<string, ShipmentRow[]>();
  for (const r of rows) {
    const port = counterpart(r);
    const list = groups.get(port);
    if (list) list.push(r);
    else groups.set(port, [r]);
  }
  const out: RouteAgg[] = [];
  for (const [port, list] of groups) {
    const o = otd(list, opts);
    const t = transitReal(list, opts);
    const arrived = list.filter((r) => r.atd && inPeriod(r.ata, opts.from, opts.to) && r.contract_transit_days !== null);
    const departed = list.filter((r) => inPeriod(r.atd, opts.from, opts.to));
    out.push({
      port,
      imports: list.filter((r) => r.flow === 'import').length,
      exports: list.filter((r) => r.flow === 'export').length,
      teus: departed.reduce((a, r) => a + r.teus, 0),
      otd: o.value,
      otd_n: o.n,
      transit_days: t.value,
      contract_days: mean(arrived.map((r) => r.contract_transit_days!)),
      deviation_days: transitDeviation(list, opts).value,
      transit_n: t.n,
    });
  }
  return out.sort((a, b) => b.teus - a.teus || a.port.localeCompare(b.port));
}

/**
 * Route with the lowest OTD (ties: more TEUs first, then port code), among routes with at least `minN` deliveries
 * measured (a route with 1 late delivery is not "the worst route"). Null when no route qualifies.
 */
export function worstRoute(routes: readonly RouteAgg[], minN = 1): RouteAgg | null {
  const measured = routes.filter((r) => r.otd !== null && r.otd_n >= minN);
  if (!measured.length) return null;
  return [...measured].sort((a, b) => a.otd! - b.otd! || b.teus - a.teus || a.port.localeCompare(b.port))[0]!;
}

/** Volume of the period: TEUs and shipments that departed (ATD) in it — the same base as the routes' TEUs. */
export function departedVolume(rows: readonly ShipmentRow[], opts: Pick<KpiOpts, 'from' | 'to'>): { teus: number; shipments: number } {
  const departed = rows.filter((r) => inPeriod(r.atd, opts.from, opts.to));
  return { teus: departed.reduce((a, r) => a + r.teus, 0), shipments: departed.length };
}

/**
 * Provenance seal of what is shown (CLAUDE.md rule 6): "sim" when simulated rows are at least half of the rows,
 * "live" otherwise; null without rows.
 */
export function dominantSource(sources: readonly string[]): 'sim' | 'live' | null {
  if (!sources.length) return null;
  const sim = sources.filter((s) => s === 'sim').length;
  return sim * 2 >= sources.length ? 'sim' : 'live';
}
