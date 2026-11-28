/**
 * GET /api/demurrage/matrix?<filtros> → D&D cost in US$ by carrier × month (the 3D bars and their table), over the
 * segments ending in the period — the same base as the `dd_cost` KPI. Carrier names from the reference table.
 */
import { matrixView } from '@/db/queries/views';
import { apiHandler } from '../../_lib/http';
import { parseFilters } from '../../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

export const GET = apiHandler(async ({ url, db, now }) => matrixView(db, parseFilters(url.searchParams, now).filters, now));
