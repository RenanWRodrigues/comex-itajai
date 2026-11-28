import { describe, expect, it } from 'vitest';
import type { TowerData } from '@/db/queries/tower';
import { kpiValues } from '@/db/queries/views';
import { fxRepo } from '@/db/repos/fx';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { apiRequest, seededApiDb } from '../_lib/testing';
import { GET } from './route';

const ctx = seededApiDb();
const get = async (q = '') => (await (await GET(apiRequest(`/api/torre${q}`))).json()) as TowerData;

describe('/api/torre', () => {
  it('tudo o que a torre mostra, com os mesmos números de /api/kpis', async () => {
    const d = await get();
    expect(d.filters).toEqual({ flow: 'all', period: 90, carrier: null });
    const to = todayLocal();
    expect(d.period).toEqual({ from: addDaysLocal(to, -89), to });
    const ref = await kpiValues(ctx.db(), ['otif', 'otd', 'dd_cost'], { filters: { from: d.period.from, to }, comexScope: 'urf_detail' }, new Date());
    expect(d.kpis.otif.value).toBe(ref.otif!.value);
    expect(d.kpis.otd.value).toBe(ref.otd!.value);
    expect(d.kpis.dd_cost.value).toBe(ref.dd_cost!.value);
    expect(d.kpis.volume.teus).toBe(d.routes.routes.reduce((a, r) => a + r.teus, 0));
    expect(d.routes.routes.length).toBeGreaterThan(0);
    expect(d.matrix.months).toHaveLength(6);
    expect(d.alerts.items.length).toBeLessThanOrEqual(9);
    expect(d.stages.stages).toHaveLength(8);
    expect(d.carriers.map((c) => c.id)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(d.source).toBe('sim');
    expect(d.worst_route === null || d.worst_route.otd_n >= 8).toBe(true);
  });

  it('importação recalcula; desembaraço é sempre da importação e some na exportação', async () => {
    const all = await get();
    const imp = await get('?flow=import');
    const exp = await get('?flow=export');
    expect(imp.kpis.otd.value).not.toBe(all.kpis.otd.value);
    expect(imp.kpis.clearance_time.value).toBe(all.kpis.clearance_time.value);
    expect(exp.kpis.clearance_time).toMatchObject({ value: null, tone: 'ref' });
    expect(exp.alerts.items).toEqual([]); // containers are import-only
  });

  it('armador filtra os KPIs mas não muda os eixos das barras 3D', async () => {
    const all = await get('?period=180');
    const a = await get('?carrier=A&period=180');
    expect(a.kpis.otd.n).toBeGreaterThan(0);
    expect(a.kpis.otd.n).toBeLessThan(all.kpis.otd.n);
    expect(a.kpis.volume.teus).toBeLessThan(all.kpis.volume.teus);
    expect(a.matrix.months).toEqual(all.matrix.months);
    expect(a.carriers).toEqual(all.carriers);
    expect(a.alerts.items.every((x) => x.carrier_id === 'A')).toBe(true);
  });

  it('demurrage em reais pela PTAX quando há cotação', async () => {
    expect((await get()).kpis.dd_cost_brl.missing_rate).toBeGreaterThan(0); // seed has no PTAX
    const to = todayLocal();
    const rates = Array.from({ length: 200 }, (_, i) => ({ date: addDaysLocal(to, -i), currency: 'USD' as const, buy: 5, sell: 5, source: 'test' }));
    await fxRepo(ctx.db()).upsert(rates);
    const d = await get();
    expect(d.kpis.dd_cost_brl).toEqual({ brl_cents: Math.round(d.kpis.dd_cost.value! * 100 * 5), missing_rate: 0 });
  });

  it('filtro inválido → 400; sem sessão → 401', async () => {
    const bad = await GET(apiRequest('/api/torre?period=7'));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/Período/);
    expect((await GET(apiRequest('/api/torre?flow=x'))).status).toBe(400);
    expect((await GET(apiRequest('/api/torre', null))).status).toBe(401);
  });
});
