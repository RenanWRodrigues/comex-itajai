/**
 * Response shapes shared by the API routes (src/app/api) and the Server Component pages: each view reads through the
 * repositories and computes with src/domain only. Formatting stays in the UI.
 */
import { referenceRepo } from '../repos/reference';
import { containersRepo } from '../repos/containers';
import type { Db } from '../client';
import type { Filters } from '../filters';
import { ddMatrix, freeTimeList, type DDMatrix, type FreeTimeItem } from '@/domain/demurrageViews';
import { compute as channelMix, type ChannelStat } from '@/domain/kpis/channel_mix';
import { meta as otdMeta } from '@/domain/kpis/otd';
import { computeKpi, getKpi, type KpiId } from '@/domain/kpis/registry';
import { compute as stageBreakdown, type StageStat } from '@/domain/kpis/stage_breakdown';
import { kpiTone, type KpiTone } from '@/domain/kpis/tone';
import { aggregateRoutes, HOME_PORTS, type RouteAgg } from '@/domain/routes';
import type { Channel, DeclarationRow, KpiOpts, KpiUnit, ShipmentRow } from '@/domain/types';
import { loadKpiInputs, type KpiQuery, type LoadedInputs } from './kpiInputs';

export type Period = { from: string; to: string };
type WithPeriod = Filters & Period;

/* ---------- KPIs ---------- */

export type KpiValue = { value: number | null; n: number; target: number | null; tone: KpiTone; unit: KpiUnit; p90?: number | null };

/** KPI values over already loaded rows (share_itajai reads its own Brazil-by-URF rows). */
export function kpiValuesFrom(loaded: LoadedInputs, ids: readonly KpiId[], opts: KpiOpts): Record<string, KpiValue> {
  const out: Record<string, KpiValue> = {};
  const o = { ...opts, ...(loaded.urf ? { urf: loaded.urf } : {}) };
  for (const id of ids) {
    const { meta } = getKpi(id);
    const r = computeKpi(id, id === 'share_itajai' ? { comex: loaded.shareRows } : loaded.inputs, o);
    out[id] = { value: r.value, n: r.n, target: meta.target, tone: kpiTone(meta, r.value), unit: meta.unit, ...(r.p90 !== undefined ? { p90: r.p90 } : {}) };
  }
  return out;
}

export async function kpiValues(db: Db, ids: readonly KpiId[], q: KpiQuery, now: Date): Promise<Record<string, KpiValue>> {
  const loaded = await loadKpiInputs(db, ids, q);
  return kpiValuesFrom(loaded, ids, { from: q.filters.from, to: q.filters.to, today: now.toISOString() });
}

/* ---------- Routes (globe + table) ---------- */

type LonLat = [number, number];
export type RouteItem = RouteAgg & { name: string; country_iso3: string | null; coords: LonLat; otd_tone: KpiTone; path: LonLat[] };
export type RoutesResponse = { home: { locode: string; name: string; coords: LonLat }; routes: RouteItem[] };

/** One item per foreign port with coordinates and the sea path `[Itajaí, ...waypoints, port]` as [lon, lat]. */
export async function routesView(db: Db, shipments: readonly ShipmentRow[], period: Period, now: Date): Promise<RoutesResponse> {
  const ref = referenceRepo(db);
  const [ports, seaRoutes] = await Promise.all([ref.ports(), ref.routes()]);
  const portBy = new Map(ports.map((p) => [p.locode, p]));
  const home = portBy.get(HOME_PORTS[0]!);
  if (!home) throw new Error('porto de Itajaí ausente das tabelas de referência');
  const homeCoords: LonLat = [home.lon, home.lat];
  const waypointsBy = new Map(seaRoutes.map((r) => [r.port_locode, r.waypoints]));
  const routes: RouteItem[] = [];
  for (const agg of aggregateRoutes(shipments, { ...period, today: now.toISOString() })) {
    const p = portBy.get(agg.port);
    if (!p || HOME_PORTS.includes(agg.port)) continue;
    const coords: LonLat = [p.lon, p.lat];
    routes.push({
      ...agg,
      name: p.name,
      country_iso3: p.country_iso3 ?? null,
      coords,
      otd_tone: kpiTone(otdMeta, agg.otd),
      path: [homeCoords, ...(waypointsBy.get(agg.port) ?? []), coords],
    });
  }
  return { home: { locode: home.locode, name: home.name, coords: homeCoords }, routes };
}

/* ---------- Demurrage ---------- */

export type MatrixResponse = DDMatrix & { carrier_names: Record<string, string> };

/** Carrier × month D&D cost in US$ over the segments ending in the period (same base as dd_cost). */
export async function matrixView(db: Db, filters: WithPeriod, now: Date): Promise<MatrixResponse> {
  const [rows, carriers] = await Promise.all([containersRepo(db).forPeriod(filters), referenceRepo(db).carriers()]);
  const m = ddMatrix(rows, { from: filters.from, to: filters.to, today: now.toISOString() });
  const names = new Map(carriers.map((c) => [c.id, c.name]));
  return { ...m, carrier_names: Object.fromEntries(m.carriers.map((id) => [id, names.get(id) ?? (id === '—' ? 'Armador não informado' : id)])) };
}

export type AlertsResponse = { threshold: number; total: number; at_risk: number; items: FreeTimeItem[] };

/** Open containers by free days remaining — a snapshot of today: the period is ignored. */
export async function freeTimeView(db: Db, filters: Filters, opts: { now: Date; threshold: number; onlyRisk?: boolean; limit: number }): Promise<AlertsResponse> {
  const { flow, carrier, terminal, port, route } = filters;
  const noPeriod = { ...(flow ? { flow } : {}), ...(carrier ? { carrier } : {}), ...(terminal ? { terminal } : {}), ...(port ? { port } : {}), ...(route ? { route } : {}) };
  const all = freeTimeList(await containersRepo(db).open(noPeriod), { today: opts.now, threshold: opts.threshold });
  const shown = opts.onlyRisk ? all.filter((i) => i.at_risk) : all;
  return { threshold: opts.threshold, total: all.length, at_risk: all.filter((i) => i.at_risk).length, items: shown.slice(0, opts.limit) };
}

/* ---------- Stages and channels ---------- */

export type StagesResponse = { stages: StageStat[]; total_days: number | null; missing: number; channels: Record<Channel, ChannelStat>; declarations: number };

export function stagesView(shipments: readonly ShipmentRow[], declarations: readonly DeclarationRow[], opts: KpiOpts): StagesResponse {
  const stages = stageBreakdown(shipments, opts);
  const channels = channelMix(declarations, opts);
  return {
    stages: stages.detail!.stages,
    total_days: stages.value,
    missing: stages.detail!.missing,
    channels: channels.detail!.channels,
    declarations: channels.n,
  };
}
