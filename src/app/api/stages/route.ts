/**
 * GET /api/stages?<filtros> → mean and p90 per stage of the import journey (stage_breakdown) and count, share and
 * clearance time per customs channel (channel_mix).
 */
import { stagesView } from '@/db/queries/views';
import { declarationsRepo } from '@/db/repos/declarations';
import { shipmentsRepo } from '@/db/repos/shipments';
import { apiHandler } from '../_lib/http';
import { parseFilters } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

export const GET = apiHandler(async ({ url, db, now }) => {
  const { filters } = parseFilters(url.searchParams, now);
  const [shipments, declarations] = await Promise.all([shipmentsRepo(db).list(filters), declarationsRepo(db).list(filters)]);
  return stagesView(shipments, declarations, { from: filters.from, to: filters.to, today: now.toISOString() });
});
