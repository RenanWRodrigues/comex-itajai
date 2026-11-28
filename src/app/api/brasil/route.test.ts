import { describe, expect, it } from 'vitest';
import type { BrasilData } from '@/db/queries/brasil';
import { comexRepo, type ComexInput } from '@/db/repos/comex';
import { refCodesRepo } from '@/db/repos/refCodes';
import { withTestDb, type TestDb } from '@/db/testing';
import { apiRequest } from '../_lib/testing';
import { GET } from './route';

const get = async (q = '') => {
  const res = await GET(apiRequest(`/api/brasil${q}`));
  return { status: res.status, body: (await res.json()) as BrasilData & { error?: string } };
};

/** Two years of a small, hand-made Comex Stat base (test data, not the app's): 2025 and jan–mar/2026, imports. */
async function seed(db: TestDb) {
  const row = (scope: ComexInput['scope'], ym: string, iso: string, fob: number, kg: number, extra: Partial<ComexInput> = {}): ComexInput => ({
    scope,
    ym,
    flow: 'import',
    country_iso3: iso,
    fob_usd: fob,
    kg,
    ...extra,
  });
  await comexRepo(db).upsert([
    row('br_country', '2026-01', 'CHN', 600, 300),
    row('br_country', '2026-03', 'CHN', 600, 300),
    row('br_country', '2026-02', 'USA', 200, 100),
    row('br_country', '2025-01', 'CHN', 1000, 1000),
    row('br_country', '2025-02', 'USA', 200, 100),
    row('urf_detail', '2026-01', 'CHN', 300, 100, { sh4: '8471', via: 'MARITIMA', urf: '0927800' }),
    row('urf_detail', '2026-02', 'USA', 100, 50, { sh4: '3004', via: 'MARITIMA', urf: '0927800' }),
    row('urf_detail', '2025-01', 'CHN', 200, 100, { sh4: '8471', via: 'MARITIMA', urf: '0927800' }),
    row('urf_detail', '2025-02', 'USA', 100, 100, { sh4: '3004', via: 'MARITIMA', urf: '0927800' }),
    { scope: 'br_urf', ym: '2026-01', flow: 'import', urf: '0927800', fob_usd: 400, kg: 150 },
    { scope: 'br_urf', ym: '2026-02', flow: 'import', urf: '0817800', fob_usd: 1000, kg: 400 },
  ]);
  await refCodesRepo(db, 'comexstat').set([
    { kind: 'country', key: '160', code: 'CHN', label: 'China' },
    { kind: 'country', key: '249', code: 'USA', label: 'Estados Unidos' },
    { kind: 'urf', key: 'itajai', code: '0927800' },
    { kind: 'meta', key: 'updated', code: '2026-04-05' },
  ]);
}

describe('/api/brasil', () => {
  it('Brasil: período até o último mês publicado, KPIs, ranking com variação e série com o ano anterior', async () =>
    withTestDb(async (db) => {
      await seed(db);
      const { status, body: d } = await get();
      expect(status).toBe(200);
      expect(d).toMatchObject({ latest: '2026-03', year: 2026, month: 3, years: [2026, 2025], period: { from: '2026-01-01', to: '2026-03-01' }, updated: '2026-04-05' });
      expect(d.kpis.fob).toBe(1400);
      expect(d.kpis.fob_yoy).toBeCloseTo(1400 / 1200 - 1);
      expect(d.kpis.share_itajai).toBeCloseTo(400 / 1400);
      expect(d.kpis.price_per_kg).toBeCloseTo(1400 / 700);
      expect(d.partners.map((p) => [p.iso3, p.fob_usd, p.trend])).toEqual([
        ['CHN', 1200, 'up'],
        ['USA', 200, 'flat'],
      ]);
      expect(d.names).toMatchObject({ CHN: 'China', USA: 'Estados Unidos' });
      expect(d.series).toEqual([
        { ym: '2026-01', fob_usd: 600, previous_usd: 1000 },
        { ym: '2026-02', fob_usd: 200, previous_usd: 200 },
        { ym: '2026-03', fob_usd: 600, previous_usd: null },
      ]);
      expect(d.surface.countries).toEqual(['CHN', 'USA']);
      expect(d.split.by).toBe('country_iso3');
      for (const r of d.split.rows) expect(r.volume + r.price).toBeCloseTo(r.total, 6);
      expect(d.sh2Options).toEqual([]); // br_country has no product detail
    }));

  it('URF Itajaí: outro recorte, decomposição por SH4 e filtro SH2; mês escolhido corta o período', async () =>
    withTestDb(async (db) => {
      await seed(db);
      const { body: d } = await get('?recorte=urf-itajai');
      expect(d.kpis.fob).toBe(400);
      expect(d.split.by).toBe('sh4');
      expect(d.split.rows.map((r) => r.key)).toEqual(['8471', '3004']);
      for (const r of d.split.rows) expect(r.volume + r.price).toBeCloseTo(r.total, 6);
      expect(d.sh2Options).toEqual(['30', '84']);
      const sh2 = (await get('?recorte=urf-itajai&sh2=84')).body;
      expect(sh2.kpis.fob).toBe(300);
      const jan = (await get('?recorte=urf-itajai&mes=1')).body;
      expect(jan).toMatchObject({ month: 1, period: { to: '2026-01-01' } });
      expect(jan.kpis.fob).toBe(300);
    }));

  it('sem dados do Comex Stat → estado vazio com a estrutura completa', async () =>
    withTestDb(async () => {
      const { status, body: d } = await get('?recorte=sc&flow=export');
      expect(status).toBe(200);
      expect(d.latest).toBeNull();
      expect(d.kpis.fob).toBeNull();
      expect(d.partners).toEqual([]);
      expect(d.split.rows).toEqual([]);
    }));

  it('filtro inválido → 400 em pt-BR; sem sessão → 401', async () =>
    withTestDb(async () => {
      expect((await get('?recorte=lua')).status).toBe(400);
      expect((await get('?recorte=lua')).body.error).toMatch(/Recorte/);
      expect((await get('?mes=13')).status).toBe(400);
      expect((await get('?sh2=8471')).status).toBe(400);
      expect((await GET(apiRequest('/api/brasil', null))).status).toBe(401);
    }));
});
