/**
 * GET /api/kpis?ids=otif,otd,…&<filtros>[&scope=brasil|sc|itajai|municipio]
 * → `{ [id]: { value, n, target, tone, unit, p90? } }` in the order asked (all KPIs when `ids` is absent).
 * Each KPI is computed by src/domain/kpis over rows the database already filtered; the tone comes from the target
 * and polarity (domain/kpis/tone.ts).
 */
import { z } from 'zod';
import { loadKpiInputs } from '@/db/queries/kpiInputs';
import { computeKpi, getKpi } from '@/domain/kpis/registry';
import { kpiTone, type KpiTone } from '@/domain/kpis/tone';
import type { KpiUnit } from '@/domain/types';
import { apiHandler } from '../_lib/http';
import { parseIds } from '../_lib/kpiIds';
import { COMEX_SCOPES, comexScopeSchema, parseFilters, parseParams } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

export type KpiValue = { value: number | null; n: number; target: number | null; tone: KpiTone; unit: KpiUnit; p90?: number | null };

const extra = z.object({ ids: z.string().max(600).optional(), scope: comexScopeSchema });

export const GET = apiHandler(async ({ url, db, now }) => {
  const { filters } = parseFilters(url.searchParams, now);
  const { ids: rawIds, scope } = parseParams(extra, url.searchParams);
  const ids = parseIds(rawIds);
  const { inputs, shareRows, urf } = await loadKpiInputs(db, ids, { filters, comexScope: COMEX_SCOPES[scope] });
  const opts = { from: filters.from, to: filters.to, today: now.toISOString(), ...(urf ? { urf } : {}) };
  const out: Record<string, KpiValue> = {};
  for (const id of ids) {
    const { meta } = getKpi(id);
    const r = computeKpi(id, id === 'share_itajai' ? { comex: shareRows } : inputs, opts);
    out[id] = {
      value: r.value,
      n: r.n,
      target: meta.target,
      tone: kpiTone(meta, r.value),
      unit: meta.unit,
      ...(r.p90 !== undefined ? { p90: r.p90 } : {}),
    };
  }
  return out;
});
