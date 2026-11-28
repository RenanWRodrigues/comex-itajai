/**
 * GET /api/port-calls/summary?by=month|terminal&<filtros: port, terminal, period/from/to>
 * → vessel calls and cargo (t) per month or terminal, plus the berth wait (berth_wait KPI) of the same calls.
 * Port calls come from ANTAQ (connector deferred — prompt 08) or terminal feeds; without data the lists are empty.
 */
import { z } from 'zod';
import { portCallsRepo, type PortCallAggregate } from '@/db/repos/portCalls';
import { compute as berthWait } from '@/domain/kpis/berth_wait';
import { apiHandler } from '../../_lib/http';
import { parseFilters, parseParams } from '../../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

export type PortCallsResponse = { by: 'month' | 'terminal'; items: PortCallAggregate[]; berth_wait_days: number | null; berth_wait_p90: number | null; calls: number };

const extra = z.object({ by: z.enum(['month', 'terminal'], { error: 'Agrupamento (by) deve ser month ou terminal.' }).default('month') });

export const GET = apiHandler(async ({ url, db, now }): Promise<PortCallsResponse> => {
  const { filters } = parseFilters(url.searchParams, now);
  const { by } = parseParams(extra, url.searchParams);
  const f = { from: filters.from, to: filters.to, ...(filters.port ? { port: filters.port } : {}), ...(filters.terminal ? { terminal: filters.terminal } : {}) };
  const repo = portCallsRepo(db);
  const [items, calls] = await Promise.all([repo.aggregate({ ...f, by }), repo.list(f)]);
  const wait = berthWait(calls, { from: filters.from, to: filters.to });
  return { by, items, berth_wait_days: wait.value, berth_wait_p90: wait.p90 ?? null, calls: calls.length };
});
