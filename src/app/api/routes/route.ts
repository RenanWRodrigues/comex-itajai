/**
 * GET /api/routes?<filtros> → aggregation for the route globe and the "Desempenho por rota" table:
 * one item per foreign port with coordinates, TEUs, OTD (and its tone), real × contracted transit and the sea path
 * `[Itajaí, ...waypoints, port]` as [lon, lat] (db/queries/views.ts → domain/routes.ts).
 */
import { routesView } from '@/db/queries/views';
import { shipmentsRepo } from '@/db/repos/shipments';
import { apiHandler } from '../_lib/http';
import { parseFilters } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

export const GET = apiHandler(async ({ url, db, now }) => {
  const { filters } = parseFilters(url.searchParams, now);
  return routesView(db, await shipmentsRepo(db).list(filters), filters, now);
});
