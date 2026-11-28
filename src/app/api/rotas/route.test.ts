import { describe, expect, it } from 'vitest';
import type { RotasData } from '@/db/queries/rotas';
import { shipmentsRepo } from '@/db/repos/shipments';
import { compute as scheduleReliability } from '@/domain/kpis/schedule_reliability';
import { counterpart } from '@/domain/routes';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { apiRequest, seededApiDb } from '../_lib/testing';
import { GET } from './route';

const ctx = seededApiDb();
const get = async (q = '') => {
  const res = await GET(apiRequest(`/api/rotas${q}`));
  return { status: res.status, body: (await res.json()) as RotasData & { error?: string } };
};

describe('/api/rotas', () => {
  it('KPIs com os mesmos números do domínio, globo com todas as rotas e tabelas da página', async () => {
    const { status, body: d } = await get('?period=180');
    expect(status).toBe(200);
    const to = todayLocal();
    const from = addDaysLocal(to, -179);
    const rows = await shipmentsRepo(ctx.db()).list({ from, to });
    expect(d.kpis.schedule_reliability.value).toBe(scheduleReliability(rows, { from, to }).value);
    expect(d.routes.routes.length).toBeGreaterThan(1);
    expect(d.ranking.length).toBeGreaterThan(0);
    expect(d.histogram.reduce((a, b) => a + b.count, 0)).toBe(d.kpis.transit_deviation.n);
    expect(d.late_total).toBeGreaterThanOrEqual(d.late.length);
    expect(d.source).toBe('sim');
  });

  it('porto filtra KPIs, matriz e atrasados, mas o globo continua com todas as rotas', async () => {
    const all = (await get('?period=180')).body;
    const port = all.routes.routes[0]!.port;
    const one = (await get(`?period=180&port=${port}`)).body;
    expect(one.filters.port).toBe(port);
    expect(one.routes.routes.length).toBe(all.routes.routes.length);
    expect(one.matrix.every((m) => m.port === port)).toBe(true);
    expect(one.late.every((v) => v.port === port)).toBe(true);
    expect(one.kpis.volume.teus).toBe(all.routes.routes.find((r) => r.port === port)!.teus);
    const to = todayLocal();
    const rows = (await shipmentsRepo(ctx.db()).list({ from: addDaysLocal(to, -179), to })).filter((r) => counterpart(r) === port);
    expect(one.kpis.schedule_reliability.n).toBe(scheduleReliability(rows, { from: addDaysLocal(to, -179), to }).n);
  });

  it('filtro inválido → 400; sem sessão → 401', async () => {
    expect((await get('?port=xangai')).status).toBe(400);
    expect((await get('?period=7')).status).toBe(400);
    expect((await GET(apiRequest('/api/rotas', null))).status).toBe(401);
  });
});
