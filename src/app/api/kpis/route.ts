/**
 * GET /api/kpis?ids=otif,otd,…&<filtros>[&scope=brasil|sc|itajai|municipio]
 * → `{ [id]: { value, n, target, tone, unit, p90? } }` in the order asked (all KPIs when `ids` is absent).
 * Each KPI is computed by src/domain/kpis over rows the database already filtered (db/queries/views.ts).
 */
import { z } from 'zod';
import { kpiValues } from '@/db/queries/views';
import { apiHandler } from '../_lib/http';
import { parseIds } from '../_lib/kpiIds';
import { COMEX_SCOPES, comexScopeSchema, parseFilters, parseParams } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const extra = z.object({ ids: z.string().max(600).optional(), scope: comexScopeSchema });

export const GET = apiHandler(async ({ url, db, now }) => {
  const { filters } = parseFilters(url.searchParams, now);
  const { ids: rawIds, scope } = parseParams(extra, url.searchParams);
  return kpiValues(db, parseIds(rawIds), { filters, comexScope: COMEX_SCOPES[scope] }, now);
});
