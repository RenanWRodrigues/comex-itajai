/**
 * GET /api/demurrage/alerts?[flow|carrier|terminal|port|route][&threshold=0–30][&only_risk=true][&limit=1–500]
 * → open containers ordered by free days remaining (most urgent first). A snapshot of today: the period is ignored.
 */
import { z } from 'zod';
import { freeTimeView } from '@/db/queries/views';
import { DEFAULT_RISK_THRESHOLD } from '@/domain/demurrage';
import { apiHandler } from '../../_lib/http';
import { parseFilters, parseParams } from '../../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const extra = z.object({
  threshold: z.coerce.number({ error: 'Limite (threshold) deve ser um número.' }).int({ error: 'Limite (threshold) deve ser inteiro.' }).min(0, { error: 'Limite (threshold) entre 0 e 30 dias.' }).max(30, { error: 'Limite (threshold) entre 0 e 30 dias.' }).default(DEFAULT_RISK_THRESHOLD),
  only_risk: z.enum(['true', 'false'], { error: 'only_risk deve ser true ou false.' }).default('false'),
  limit: z.coerce.number({ error: 'Limite de itens (limit) deve ser um número.' }).int().min(1, { error: 'limit entre 1 e 500.' }).max(500, { error: 'limit entre 1 e 500.' }).default(100),
});

export const GET = apiHandler(async ({ url, db, now }) => {
  const { filters } = parseFilters(url.searchParams, now);
  const { threshold, only_risk, limit } = parseParams(extra, url.searchParams);
  return freeTimeView(db, filters, { now, threshold, onlyRisk: only_risk === 'true', limit });
});
