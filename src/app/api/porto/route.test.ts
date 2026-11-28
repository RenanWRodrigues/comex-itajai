import { describe, expect, it } from 'vitest';
import type { PortoData } from '@/db/queries/porto';
import { portCallsRepo } from '@/db/repos/portCalls';
import { withTestDb } from '@/db/testing';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { apiRequest } from '../_lib/testing';
import { GET } from './route';

const get = async (q = '') => {
  const res = await GET(apiRequest(`/api/porto${q}`));
  return { status: res.status, body: (await res.json()) as PortoData & { error?: string } };
};

describe('/api/porto', () => {
  it('sem escalas da ANTAQ: estrutura completa, Itajaí + portos escolhidos, tudo vazio', async () =>
    withTestDb(async () => {
      const { status, body: d } = await get('?portos=BRPNG,BRIOA');
      expect(status).toBe(200);
      expect(d.total_calls).toBe(0);
      expect(d.ports.map((p) => p.name)).toEqual(['Itajaí', 'Paranaguá', 'Itapoá']);
      expect(d.months).toHaveLength(12);
      expect(d.cells).toHaveLength(36);
      expect(d.cells.every((c) => c.calls === 0 && c.wait_hours === null)).toBe(true);
      expect(d.headline).toBeNull();
      expect(d.ranking).toEqual([]);
    }));

  it('com escalas: espera por porto e mês, KPIs do complexo e título com a variação', async () =>
    withTestDb(async (db) => {
      const today = todayLocal();
      const thisMonth = `${today.slice(0, 7)}-02`;
      const lastMonth = `${addDaysLocal(`${today.slice(0, 7)}-01`, -15).slice(0, 7)}-02`;
      const call = (id: string, port: string, day: string, waitH: number, stayH: number, t: number) => {
        const arrived = new Date(`${day}T00:00:00-03:00`);
        const berthed = new Date(arrived.getTime() + waitH * 3_600_000);
        return { external_id: id, port_locode: port, arrived_at: arrived.toISOString(), berthed_at: berthed.toISOString(), unberthed_at: new Date(berthed.getTime() + stayH * 3_600_000).toISOString(), cargo_tonnes: t };
      };
      await portCallsRepo(db).upsert([
        call('1', 'BRITJ', lastMonth, 10, 20, 3000),
        call('2', 'BRITJ', thisMonth, 16, 30, 1000),
        call('3', 'BRNVT', thisMonth, 4, 10, 2000),
        call('4', 'BRPNG', thisMonth, 30, 40, 4000),
      ]);
      const { body: d } = await get('?meses=6&portos=BRPNG');
      expect(d.ports.map((p) => p.locode)).toEqual(['BRITJ', 'BRPNG']);
      expect(d.cells.find((c) => c.port === 'BRITJ' && c.ym === thisMonth.slice(0, 7))).toMatchObject({ calls: 1, wait_hours: 16, stay_hours: 30, tonnes: 1000 });
      expect(d.cells.find((c) => c.port === 'BRPNG' && c.ym === thisMonth.slice(0, 7))).toMatchObject({ wait_hours: 30 });
      expect(d.summary).toMatchObject({ calls: 3, tonnes: 6000, complex_share: 0.6 });
      expect(d.summary.wait_hours).toBeCloseTo(10);
      expect(d.headline?.title).toMatch(/^Espera média para atracar em Itajaí subiu para 16 h em /);
      expect(d.ranking.map((r) => r.name)).toEqual(['Itajaí', 'Paranaguá', 'Navegantes']);
    }));

  it('portos= vazio é válido (só Itajaí); filtro inválido → 400', async () =>
    withTestDb(async () => {
      expect((await get('?portos=')).body.ports.map((p) => p.locode)).toEqual(['BRITJ']);
      expect((await get('?meses=7')).status).toBe(400);
      const bad = await get('?portos=BRSSZ');
      expect(bad.status).toBe(400);
      expect(bad.body.error).toMatch(/Portos de comparação/);
      expect((await GET(apiRequest('/api/porto', null))).status).toBe(401);
    }));
});
