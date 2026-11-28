import { describe, expect, it } from 'vitest';
import { comexRepo } from '@/db/repos/comex';
import { refCodesRepo } from '@/db/repos/refCodes';
import { shipmentsRepo } from '@/db/repos/shipments';
import { seedSimulated } from '@/db/seed';
import { withTestDb } from '@/db/testing';
import { compute as otd } from '@/domain/kpis/otd';
import { kpiIds } from '@/domain/kpis/registry';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { apiRequest, installBrokenDb } from '../_lib/testing';
import { GET } from './route';

it('devolve KPIs pedidos com tom pela meta', async () =>
  withTestDb(async (db) => {
    await seedSimulated(db, { today: todayLocal(), count: 160 });
    const res = await GET(apiRequest('/api/kpis?ids=otif,otd&flow=import&period=90'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, max-age=300');
    const body = await res.json();
    expect(Object.keys(body)).toEqual(['otif', 'otd']);
    expect(['good', 'warn', 'bad']).toContain(body.otif.tone);
    expect(body.otd).toMatchObject({ target: 0.95, unit: 'pct' });

    // Same number as the domain function over the same rows (the route never recomputes a formula).
    const to = todayLocal();
    const from = addDaysLocal(to, -89);
    const rows = await shipmentsRepo(db).list({ flow: 'import', from, to });
    expect(body.otd.value).toBe(otd(rows, { from, to }).value);
    expect(body.otd.n).toBeGreaterThan(0);
  }));

it('rejeita filtro inválido com 400 em pt-BR', async () =>
  withTestDb(async () => {
    const res = await GET(apiRequest('/api/kpis?period=7'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/período/i);
  }));

describe('/api/kpis', () => {
  it('sem sessão → 401', async () => {
    const res = await GET(apiRequest('/api/kpis?ids=otd', null));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toMatch(/login/i);
  });

  it('indicador desconhecido → 400; ids repetidos contam uma vez', async () => {
    await withTestDb(async () => {
      const res = await GET(apiRequest('/api/kpis?ids=otd,nope'));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('Indicador desconhecido: nope.');
      const ok = await (await GET(apiRequest('/api/kpis?ids=otd,otd'))).json();
      expect(Object.keys(ok)).toEqual(['otd']);
    });
  });

  it('sem ids devolve todos; banco vazio → valores nulos com tom ref, nunca zero', async () =>
    withTestDb(async () => {
      const body = await (await GET(apiRequest('/api/kpis'))).json();
      expect(Object.keys(body)).toEqual(kpiIds);
      expect(body.otd).toEqual({ value: null, n: 0, target: 0.95, tone: 'ref', unit: 'pct' });
      expect(body.transit_real).toMatchObject({ value: null, p90: null });
    }));

  it('participação de Itajaí usa Brasil por URF e o código descoberto da URF', async () =>
    withTestDb(async (db) => {
      const ym = todayLocal().slice(0, 7);
      const base = { ym, flow: 'export' as const, scope: 'br_urf' as const, kg: 1 };
      await comexRepo(db).upsert([
        { ...base, urf: '0927800', fob_usd: 25 },
        { ...base, urf: '0817600', fob_usd: 75 },
      ]);
      const q = '/api/kpis?ids=share_itajai&flow=export&period=30';
      expect((await (await GET(apiRequest(q))).json()).share_itajai.value).toBeNull(); // URF ainda não descoberta
      await refCodesRepo(db, 'comexstat').set([{ kind: 'urf', key: 'itajai', code: '0927800' }]);
      expect((await (await GET(apiRequest(q))).json()).share_itajai).toMatchObject({ value: 0.25, n: 2, tone: 'ref' });
    }));

  it('FOB do recorte escolhido e variação anual com o ano anterior', async () =>
    withTestDb(async (db) => {
      const ym = todayLocal().slice(0, 7);
      const prev = `${Number(ym.slice(0, 4)) - 1}${ym.slice(4)}`;
      const row = { flow: 'import' as const, kg: 10 };
      await comexRepo(db).upsert([
        { ...row, ym, scope: 'urf_detail', fob_usd: 120 },
        { ...row, ym: prev, scope: 'urf_detail', fob_usd: 100 },
        { ...row, ym, scope: 'br_country', fob_usd: 9999 },
      ]);
      const body = await (await GET(apiRequest('/api/kpis?ids=fob,fob_yoy&period=30&scope=itajai'))).json();
      expect(body.fob.value).toBe(120);
      expect(body.fob_yoy.value).toBeCloseTo(0.2);
      const br = await (await GET(apiRequest('/api/kpis?ids=fob&period=30&scope=brasil'))).json();
      expect(br.fob.value).toBe(9999);
      expect((await GET(apiRequest('/api/kpis?ids=fob&scope=mundo'))).status).toBe(400);
    }));

  it('erro inesperado → 500 genérico, sem a mensagem do banco', async () => {
    const restore = installBrokenDb('connection to postgres://user:senha@host failed');
    try {
      const res = await GET(apiRequest('/api/kpis?ids=otd'));
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(text).toMatch(/Erro interno/);
      expect(text).not.toMatch(/senha|postgres/);
    } finally {
      restore();
    }
  });
});
