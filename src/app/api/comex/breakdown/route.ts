/**
 * GET /api/comex/breakdown?by=country|sh4|via|uf|urf|municipality&scope=…&<filtros: flow, period/from/to>[&limit=1–50]
 * → FOB by the chosen dimension, largest first, with share of the total and the tail summed in `others`.
 */
import { z } from 'zod';
import { comexRepo } from '@/db/repos/comex';
import { comexBreakdown, type Breakdown, type BreakdownKey } from '@/domain/comexViews';
import { apiHandler } from '../../_lib/http';
import { COMEX_SCOPES, comexScopeSchema, parseFilters, parseParams } from '../../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const BY = { country: 'country_iso3', sh4: 'sh4', via: 'via', uf: 'uf', urf: 'urf', municipality: 'municipality' } as const satisfies Record<string, BreakdownKey>;

export type BreakdownResponse = Breakdown & { scope: keyof typeof COMEX_SCOPES; by: keyof typeof BY };

const extra = z.object({
  scope: comexScopeSchema,
  by: z.enum(Object.keys(BY) as [keyof typeof BY, ...(keyof typeof BY)[]], { error: 'Agrupamento (by) deve ser country, sh4, via, uf, urf ou municipality.' }).default('country'),
  limit: z.coerce.number({ error: 'limit deve ser um número.' }).int().min(1, { error: 'limit entre 1 e 50.' }).max(50, { error: 'limit entre 1 e 50.' }).default(10),
});

export const GET = apiHandler(async ({ url, db, now }): Promise<BreakdownResponse> => {
  const { filters } = parseFilters(url.searchParams, now);
  const { scope, by, limit } = parseParams(extra, url.searchParams);
  const rows = await comexRepo(db).rows({ scope: COMEX_SCOPES[scope], from: filters.from, to: filters.to, ...(filters.flow ? { flow: filters.flow } : {}) });
  return { scope, by, ...comexBreakdown(rows, BY[by], { from: filters.from, to: filters.to, limit }) };
});
