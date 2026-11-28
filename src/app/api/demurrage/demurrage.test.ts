import { describe, expect, it } from 'vitest';
import { containersRepo } from '@/db/repos/containers';
import { compute as ddCost } from '@/domain/kpis/dd_cost';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { apiRequest, seededApiDb } from '../_lib/testing';
import type { AlertsResponse, MatrixResponse } from '@/db/queries/views';
import { GET as matrixGET } from './matrix/route';
import { GET as alertsGET } from './alerts/route';
import { GET as stagesGET } from '../stages/route';

const ctx = seededApiDb();

describe('/api/demurrage/matrix', () => {
  it('armador × mês em US$, com o mesmo total do KPI dd_cost', async () => {
    const res = await matrixGET(apiRequest('/api/demurrage/matrix?period=180'));
    expect(res.status).toBe(200);
    const m = (await res.json()) as MatrixResponse;
    expect(m.months.length).toBeGreaterThanOrEqual(6);
    expect(m.cells.length).toBeGreaterThan(0);
    for (const c of m.cells) {
      expect(m.months).toContain(c.ym);
      expect(Number.isInteger(c.usd_cents)).toBe(true);
      expect(m.carrier_names[c.carrier_id]).toBeTruthy();
    }
    const to = todayLocal();
    const from = addDaysLocal(to, -179);
    const rows = await containersRepo(ctx.db()).forPeriod({ from, to });
    const total = m.cells.reduce((a, c) => a + c.usd_cents, 0) / 100;
    expect(total).toBeCloseTo(ddCost(rows, { from, to, today: new Date().toISOString() }).value ?? 0, 2);
  });

  it('sem sessão 401', async () => {
    expect((await matrixGET(apiRequest('/api/demurrage/matrix', null))).status).toBe(401);
  });
});

describe('/api/demurrage/alerts', () => {
  it('contêineres em aberto do mais urgente ao menos', async () => {
    const a = (await (await alertsGET(apiRequest('/api/demurrage/alerts'))).json()) as AlertsResponse;
    expect(a.threshold).toBe(3);
    expect(a.total).toBeGreaterThan(0);
    expect(a.items.map((i) => i.remaining)).toEqual([...a.items.map((i) => i.remaining)].sort((x, y) => x - y));
    expect(a.items.filter((i) => i.at_risk).length).toBe(Math.min(a.at_risk, a.items.length));
  });

  it('only_risk, limite e threshold', async () => {
    const r = (await (await alertsGET(apiRequest('/api/demurrage/alerts?only_risk=true&threshold=30&limit=2'))).json()) as AlertsResponse;
    expect(r.threshold).toBe(30);
    expect(r.items.length).toBeLessThanOrEqual(2);
    expect(r.items.every((i) => i.at_risk)).toBe(true);
    const bad = await alertsGET(apiRequest('/api/demurrage/alerts?threshold=99'));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/entre 0 e 30/);
    expect((await alertsGET(apiRequest('/api/demurrage/alerts?limit=0'))).status).toBe(400);
  });
});

describe('/api/stages', () => {
  it('médias por etapa e por canal', async () => {
    const res = await stagesGET(apiRequest('/api/stages?period=180&flow=import'));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.stages.map((s: { id: string }) => s.id)).toEqual(['transit', 'berth_wait', 'discharge', 'registration', 'channel', 'release', 'pickup', 'delivery']);
    expect(b.stages[0].mean).toBeGreaterThan(0);
    expect(Object.keys(b.channels).sort()).toEqual(['amarelo', 'cinza', 'verde', 'vermelho']);
    expect(b.declarations).toBeGreaterThan(0);
  });
});
