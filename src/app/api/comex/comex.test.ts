import { describe, expect, it } from 'vitest';
import { comexRepo } from '@/db/repos/comex';
import { portCallsRepo } from '@/db/repos/portCalls';
import { withTestDb } from '@/db/testing';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { apiRequest } from '../_lib/testing';
import { GET as seriesGET, type SeriesResponse } from './series/route';
import { GET as breakdownGET, type BreakdownResponse } from './breakdown/route';
import { GET as portCallsGET, type PortCallsResponse } from '../port-calls/summary/route';

const ym = todayLocal().slice(0, 7);
const seedComex = (db: Parameters<typeof comexRepo>[0]) => {
  const r = { ym, flow: 'import' as const, scope: 'urf_detail' as const, via: 'MARITIMA' };
  return comexRepo(db).upsert([
    { ...r, country_iso3: 'CHN', sh4: '8471', fob_usd: 600, kg: 300, freight_usd: 60 },
    { ...r, country_iso3: 'USA', sh4: '8471', fob_usd: 300, kg: 100, freight_usd: 30 },
    { ...r, country_iso3: 'DEU', sh4: '3004', fob_usd: 100, kg: 10, freight_usd: 10 },
    { ...r, scope: 'br_country', country_iso3: 'CHN', sh4: '8471', fob_usd: 99_999, kg: 1 },
  ]);
};

describe('/api/comex/*', () => {
  it('série mensal do recorte pedido', async () =>
    withTestDb(async (db) => {
      await seedComex(db);
      const s = (await (await seriesGET(apiRequest('/api/comex/series?period=30&scope=itajai'))).json()) as SeriesResponse;
      expect(s.points).toEqual([{ ym, fob_usd: 1000, kg: 410, price_per_kg: 1000 / 410, freight_share: 0.1, rows: 3 }]);
      const chn = (await (await seriesGET(apiRequest('/api/comex/series?period=30&country=CHN'))).json()) as SeriesResponse;
      expect(chn.points[0]!.fob_usd).toBe(600);
      expect((await seriesGET(apiRequest('/api/comex/series?country=china'))).status).toBe(400);
      expect((await seriesGET(apiRequest('/api/comex/series?sh4=84'))).status).toBe(400);
    }));

  it('agregado por país com participação e "outros"', async () =>
    withTestDb(async (db) => {
      await seedComex(db);
      const b = (await (await breakdownGET(apiRequest('/api/comex/breakdown?period=30&by=country&limit=2'))).json()) as BreakdownResponse;
      expect(b).toMatchObject({ scope: 'itajai', by: 'country', total_fob_usd: 1000, others: { count: 1, fob_usd: 100, share: 0.1 } });
      expect(b.items.map((i) => [i.key, i.share])).toEqual([
        ['CHN', 0.6],
        ['USA', 0.3],
      ]);
      const bySh4 = (await (await breakdownGET(apiRequest('/api/comex/breakdown?period=30&by=sh4'))).json()) as BreakdownResponse;
      expect(bySh4.items[0]).toMatchObject({ key: '8471', fob_usd: 900 });
      const bad = await breakdownGET(apiRequest('/api/comex/breakdown?by=ncm'));
      expect(bad.status).toBe(400);
      expect((await bad.json()).error).toMatch(/Agrupamento/);
      expect((await breakdownGET(apiRequest('/api/comex/breakdown', null))).status).toBe(401);
    }));
});

describe('/api/port-calls/summary', () => {
  it('escalas e carga por mês ou terminal, com a espera para atracação', async () =>
    withTestDb(async (db) => {
      const day = addDaysLocal(todayLocal(), -5);
      await portCallsRepo(db).upsert([
        { external_id: 'A1', port_locode: 'BRITJ', terminal_id: 'T1', arrived_at: `${day}T08:00:00-03:00`, berthed_at: `${day}T20:00:00-03:00`, cargo_tonnes: 1000 },
        { external_id: 'A2', port_locode: 'BRITJ', terminal_id: 'T2', arrived_at: `${day}T08:00:00-03:00`, berthed_at: `${day}T14:00:00-03:00`, cargo_tonnes: 500 },
      ]);
      const m = (await (await portCallsGET(apiRequest('/api/port-calls/summary?period=30'))).json()) as PortCallsResponse;
      expect(m).toMatchObject({ by: 'month', calls: 2, items: [{ key: day.slice(0, 7), calls: 2, cargo_tonnes: 1500 }] });
      expect(m.berth_wait_days).toBeCloseTo(0.375); // (12 h + 6 h) / 2 = 9 h
      const t = (await (await portCallsGET(apiRequest('/api/port-calls/summary?period=30&by=terminal&terminal=T1'))).json()) as PortCallsResponse;
      expect(t.items).toEqual([{ key: 'T1', calls: 1, cargo_tonnes: 1000 }]);
      expect((await portCallsGET(apiRequest('/api/port-calls/summary?by=year'))).status).toBe(400);
    }));

  it('sem escalas (ANTAQ adiada) → listas vazias e espera nula', async () =>
    withTestDb(async () => {
      const m = (await (await portCallsGET(apiRequest('/api/port-calls/summary'))).json()) as PortCallsResponse;
      expect(m).toEqual({ by: 'month', items: [], berth_wait_days: null, berth_wait_p90: null, calls: 0 });
    }));
});
