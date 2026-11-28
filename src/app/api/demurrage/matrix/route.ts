/**
 * GET /api/demurrage/matrix?<filtros> → D&D cost in US$ by carrier × month (the 3D bars and their table), over the
 * segments ending in the period — the same base as the `dd_cost` KPI. Carrier names from the reference table.
 */
import { containersRepo } from '@/db/repos/containers';
import { referenceRepo } from '@/db/repos/reference';
import { ddMatrix, type DDMatrix } from '@/domain/demurrageViews';
import { apiHandler } from '../../_lib/http';
import { parseFilters } from '../../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

export type MatrixResponse = DDMatrix & { carrier_names: Record<string, string> };

export const GET = apiHandler(async ({ url, db, now }): Promise<MatrixResponse> => {
  const { filters } = parseFilters(url.searchParams, now);
  const [rows, carriers] = await Promise.all([containersRepo(db).forPeriod(filters), referenceRepo(db).carriers()]);
  const m = ddMatrix(rows, { from: filters.from, to: filters.to, today: now.toISOString() });
  const names = new Map(carriers.map((c) => [c.id, c.name]));
  return { ...m, carrier_names: Object.fromEntries(m.carriers.map((id) => [id, names.get(id) ?? (id === '—' ? 'Armador não informado' : id)])) };
});
