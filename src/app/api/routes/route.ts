/**
 * GET /api/routes?<filtros> → aggregation for the route globe and the "Desempenho por rota" table:
 * one item per foreign port with coordinates, TEUs, OTD (and its tone), real × contracted transit and the sea path
 * `[Itajaí, ...waypoints, port]` as [lon, lat]. Aggregation by src/domain/routes.ts.
 */
import { referenceRepo } from '@/db/repos/reference';
import { shipmentsRepo } from '@/db/repos/shipments';
import { meta as otdMeta } from '@/domain/kpis/otd';
import { kpiTone } from '@/domain/kpis/tone';
import { aggregateRoutes, HOME_PORTS, type RouteAgg } from '@/domain/routes';
import { apiHandler } from '../_lib/http';
import { parseFilters } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

type LonLat = [number, number];
export type RouteItem = RouteAgg & { name: string; country_iso3: string | null; coords: LonLat; otd_tone: ReturnType<typeof kpiTone>; path: LonLat[] };
export type RoutesResponse = { home: { locode: string; name: string; coords: LonLat }; routes: RouteItem[] };

export const GET = apiHandler(async ({ url, db, now }): Promise<RoutesResponse> => {
  const { filters } = parseFilters(url.searchParams, now);
  const ref = referenceRepo(db);
  const [rows, ports, seaRoutes] = await Promise.all([shipmentsRepo(db).list(filters), ref.ports(), ref.routes()]);
  const portBy = new Map(ports.map((p) => [p.locode, p]));
  const home = portBy.get(HOME_PORTS[0]!);
  if (!home) throw new Error('porto de Itajaí ausente das tabelas de referência');
  const homeCoords: LonLat = [home.lon, home.lat];
  const waypointsBy = new Map(seaRoutes.map((r) => [r.port_locode, r.waypoints]));
  const routes: RouteItem[] = [];
  for (const agg of aggregateRoutes(rows, { from: filters.from, to: filters.to, today: now.toISOString() })) {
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
});
