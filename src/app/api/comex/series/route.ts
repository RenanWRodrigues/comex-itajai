/**
 * GET /api/comex/series?scope=brasil|sc|itajai|municipio&<filtros: flow, period/from/to>[&country=CHN][&sh4=8471]
 * → monthly FOB, kg, US$/kg and freight ÷ FOB of one Comex Stat slice (domain/comexViews.ts).
 */
import { z } from 'zod';
import { comexRepo } from '@/db/repos/comex';
import { comexSeries, type ComexPoint } from '@/domain/comexViews';
import { apiHandler } from '../../_lib/http';
import { COMEX_SCOPES, comexScopeSchema, parseFilters, parseParams } from '../../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

export type SeriesResponse = { scope: keyof typeof COMEX_SCOPES; points: ComexPoint[] };

const extra = z.object({
  scope: comexScopeSchema,
  country: z.string().regex(/^[A-Z]{3}$/, { error: 'País (country) em ISO 3166 alfa-3, ex.: CHN.' }).optional(),
  sh4: z.string().regex(/^\d{4}$/, { error: 'Posição SH4 (sh4) com 4 dígitos, ex.: 8471.' }).optional(),
});

export const GET = apiHandler(async ({ url, db, now }): Promise<SeriesResponse> => {
  const { filters } = parseFilters(url.searchParams, now);
  const { scope, country, sh4 } = parseParams(extra, url.searchParams);
  const rows = await comexRepo(db).rows({
    scope: COMEX_SCOPES[scope],
    from: filters.from,
    to: filters.to,
    ...(filters.flow ? { flow: filters.flow } : {}),
    ...(country ? { country } : {}),
    ...(sh4 ? { sh4 } : {}),
  });
  return { scope, points: comexSeries(rows, filters.from, filters.to) };
});
