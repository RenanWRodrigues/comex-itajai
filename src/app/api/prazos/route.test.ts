import { describe, expect, it } from 'vitest';
import type { PrazosData } from '@/db/queries/prazos';
import { shipmentsRepo } from '@/db/repos/shipments';
import { compute as leadTime } from '@/domain/kpis/lead_time';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { apiRequest, seededApiDb } from '../_lib/testing';
import { GET } from './route';

const ctx = seededApiDb();
const get = async (q = '') => {
  const res = await GET(apiRequest(`/api/prazos${q}`));
  return { status: res.status, body: (await res.json()) as PrazosData & { error?: string } };
};

describe('/api/prazos', () => {
  it('KPIs, grade etapa × semana, canais e os 20 maiores lead times', async () => {
    const { status, body: d } = await get('?period=180');
    expect(status).toBe(200);
    const to = todayLocal();
    const from = addDaysLocal(to, -179);
    expect(d.kpis.lead_time.value).toBe(leadTime(await shipmentsRepo(ctx.db()).list({ from, to }), { from, to }).value);
    expect(d.stages).toHaveLength(8);
    expect(d.grid).toHaveLength(8);
    for (const row of d.grid) expect(row).toHaveLength(d.weeks.length);
    expect(d.weeks.length).toBeGreaterThanOrEqual(26);
    expect(d.slowest.length).toBeLessThanOrEqual(20);
    expect(d.slowest.map((s) => s.lead_days)).toEqual([...d.slowest.map((s) => s.lead_days)].sort((a, b) => b - a));
    expect(d.slowest[0]!.stages).toHaveLength(8);
    expect(d.kpis.green_share).toBeGreaterThan(0);
  });

  it('o embarque escolhido só vai para a URL: o payload é o mesmo', async () => {
    const a = (await get('?period=90')).body;
    const b = (await get(`?period=90&embarque=${a.slowest[0]!.booking_ref}`)).body;
    expect(b.filters.booking).toBe(a.slowest[0]!.booking_ref);
    expect(b.slowest).toEqual(a.slowest);
  });

  it('filtro inválido → 400', async () => {
    expect((await get('?embarque=%3Cx%3E')).status).toBe(400);
    expect((await get('?flow=both')).status).toBe(400);
  });
});
