import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@/db/testing';
import { comexRepo } from '@/db/repos/comex';
import { refCodesRepo } from '@/db/repos/refCodes';
import { createComexStat } from '@/connectors/comexstat/client';
import { mockComexStat } from '@/connectors/comexstat/testing/msw';
import { computeKpi } from '@/domain/kpis/registry';
import { addMonths, chunkMonths, ingestComexStat, monthsBetween, SCOPES, windowFor } from './comexstat';

/** API without the real waits (rate limit and retry sleeps). */
const fastApi = () => createComexStat({ queriesPerMinute: 1e6, lookupsPerMinute: 1e6, sleep: async () => undefined });

describe('janela e pedaços', () => {
  it('soma meses atravessando o ano', () => {
    expect(addMonths('2026-01', -2)).toBe('2025-11');
    expect(addMonths('2025-12', 1)).toBe('2026-01');
    expect(monthsBetween('2025-11', '2026-02')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });
  it('primeira carga começa em janeiro do ano anterior; depois, 2 meses antes do último', () => {
    expect(windowFor(null, '2026-10')).toEqual({ from: '2025-01', to: '2026-10' });
    expect(windowFor('2026-10', '2026-10')).toEqual({ from: '2026-08', to: '2026-10' });
    expect(windowFor('2026-01', '2026-02')).toEqual({ from: '2025-11', to: '2026-02' });
  });
  it('carga histórica (bootstrap): `since` antecipa o início, nunca o atrasa', () => {
    expect(windowFor(null, '2026-10', '2023-11')).toEqual({ from: '2023-11', to: '2026-10' });
    expect(windowFor('2026-10', '2026-10', '2023-11')).toEqual({ from: '2023-11', to: '2026-10' });
    expect(windowFor('2026-10', '2026-10', '2026-10')).toEqual({ from: '2026-08', to: '2026-10' });
  });
  it('pedaços nunca atravessam o ano (a API devolveria vazio)', () => {
    expect(chunkMonths('2025-11', '2026-04', 3)).toEqual([['2025-11', '2025-12'], ['2026-01', '2026-02', '2026-03'], ['2026-04']]);
    expect(chunkMonths('2025-01', '2026-10', 12).map((c) => [c[0], c.at(-1)])).toEqual([
      ['2025-01', '2025-12'],
      ['2026-01', '2026-10'],
    ]);
  });
});

describe('ingestComexStat', () => {
  const srv = mockComexStat();
  beforeAll(() => srv.listen({ onUnhandledRequest: 'error' }));
  afterAll(() => srv.close());
  let db: TestDb;
  beforeEach(async () => {
    srv.requests.length = 0;
    db = await createTestDb();
  });
  afterEach(() => db.$client.close());

  it('ingestão é incremental e idempotente', async () => {
    await ingestComexStat(db, { now: '2026-11-24', api: fastApi() });
    const n1 = await db.execute('select count(*)::int n from comex_monthly');
    const firstRun = srv.requests.length;
    srv.requests.length = 0;
    await ingestComexStat(db, { now: '2026-11-24', api: fastApi(), force: true });
    const n2 = await db.execute('select count(*)::int n from comex_monthly');
    expect(n2.rows[0]).toEqual(n1.rows[0]);
    // Second run only re-reads the last 3 months of each scope × flow (2026-08..2026-10).
    expect(srv.requests.every((r) => r.body.period.from >= '2026-08')).toBe(true);
    expect(srv.requests.length).toBeLessThan(firstRun);
    expect(srv.requests.length).toBe(SCOPES.length * 2);
  });

  it('resolve a URF de Itajaí pela API, sem código fixo, e usa o código nas consultas', async () => {
    await ingestComexStat(db, { now: '2026-11-24', api: fastApi() });
    const refs = refCodesRepo(db, 'comexstat');
    expect((await refs.get('urf', 'itajai'))!.code).toBe('0927800');
    expect((await refs.get('state', 'SC'))!.code).toBe('44');
    expect((await refs.get('city', 'itajai'))!.code).toBe('4208203');
    const urfQueries = srv.requests.filter((r) => r.body.filters.some((f) => f.filter === 'urf'));
    // The discovery query compares every ITAJAI candidate; the detail queries use the chosen one.
    expect(urfQueries[0]!.body.filters[0]!.values.length).toBeGreaterThan(1);
    expect(urfQueries.slice(1).every((r) => r.body.filters[0]!.values.join() === '0927800')).toBe(true);
    const sc = srv.requests.filter((r) => r.body.filters.some((f) => f.filter === 'state'));
    expect(sc.every((r) => r.body.filters[0]!.values.join() === '44')).toBe(true);
  });

  it('sem atualização nova no Comex Stat não consulta nada; --force reprocessa', async () => {
    await ingestComexStat(db, { now: '2026-11-24', api: fastApi() });
    srv.requests.length = 0;
    expect(await ingestComexStat(db, { now: '2026-11-24', api: fastApi() })).toEqual({ rows: 0, issues: [] });
    expect(srv.requests).toEqual([]);
    expect((await ingestComexStat(db, { now: '2026-11-24', api: fastApi(), force: true })).rows).toBeGreaterThan(0);
  });

  it('com códigos em cache não refaz a descoberta', async () => {
    await ingestComexStat(db, { now: '2026-11-24', api: fastApi() });
    srv.requests.length = 0;
    await ingestComexStat(db, { now: '2026-11-24', api: fastApi(), force: true });
    expect(srv.requests.filter((r) => r.body.filters.some((f) => f.filter === 'urf' && f.values.length > 1))).toEqual([]);
  });

  it('grava cada recorte separado, com os códigos certos, e nunca pede período entre anos', async () => {
    const r = await ingestComexStat(db, { now: '2026-11-24', api: fastApi() });
    expect(r.rows).toBeGreaterThan(0);
    for (const q of srv.requests) expect(q.body.period.from.slice(0, 4)).toBe(q.body.period.to.slice(0, 4));
    const repo = comexRepo(db);
    const urf = await repo.rows({ scope: 'urf_detail', flow: 'import' });
    expect(urf.every((x) => x.urf === '0927800' && x.sh4 && x.via)).toBe(true);
    expect(new Set(urf.map((x) => x.via))).toEqual(new Set(['01', '04'])); // MARITIMA, AEREA → codes
    const city = await repo.rows({ scope: 'city_detail', flow: 'export' });
    expect(new Set(city.map((x) => x.municipality))).toEqual(new Set(['4208203', '4211306']));
    const state = await repo.rows({ scope: 'br_state', flow: 'import' });
    expect(new Set(state.map((x) => x.uf))).toEqual(new Set(['SC', 'SP']));
    expect(await repo.lastYm('br_country', 'export')).toBe('2026-10');
    expect((await repo.rows({ scope: 'br_country', flow: 'import' }))[0]!.ym).toBe('2025-01');
    // Countries: ISO from the per-country table; "A Designar" has none (null) and is not an error.
    const countries = new Set((await repo.rows({ scope: 'br_country' })).map((x) => x.country_iso3));
    expect(countries).toEqual(new Set(['CHN', 'USA', 'ARG', null]));
    expect(r.issues).toEqual([]);
  });

  it('o limite "now" corta a janela antes do último mês publicado', async () => {
    await ingestComexStat(db, { now: '2026-06-15', api: fastApi(), scopes: ['br_country'] });
    expect(await comexRepo(db).lastYm('br_country', 'import')).toBe('2026-06');
  });

  it('revisão da fonte substitui os meses reprocessados', async () => {
    let scale = 1;
    const reviewing = mockComexStat({ scale: () => scale });
    srv.close();
    reviewing.listen({ onUnhandledRequest: 'error' });
    try {
      await ingestComexStat(db, { now: '2026-11-24', api: fastApi(), scopes: ['br_country'] });
      const before = await comexRepo(db).rows({ scope: 'br_country', flow: 'export' });
      scale = 2;
      await ingestComexStat(db, { now: '2026-11-24', api: fastApi(), scopes: ['br_country'], force: true });
      const after = await comexRepo(db).rows({ scope: 'br_country', flow: 'export' });
      expect(after).toHaveLength(before.length);
      const fob = (rows: typeof after, ym: string) => rows.filter((x) => x.ym === ym).reduce((a, x) => a + x.fob_usd, 0);
      expect(fob(after, '2026-10')).toBe(2 * fob(before, '2026-10')); // revised window
      expect(fob(after, '2026-07')).toBe(fob(before, '2026-07')); // outside the window: untouched
    } finally {
      reviewing.close();
      srv.listen({ onUnhandledRequest: 'error' });
    }
  });

  it('os KPIs de comércio exterior calculam sobre os dados ingeridos', async () => {
    await ingestComexStat(db, { now: '2026-11-24', api: fastApi() });
    const repo = comexRepo(db);
    const opts = { from: '2026-01-01', to: '2026-10-31', urf: (await refCodesRepo(db, 'comexstat').get('urf', 'itajai'))!.code };
    const brCountry = await repo.rows({ scope: 'br_country', flow: 'import' });
    const brUrf = await repo.rows({ scope: 'br_urf', flow: 'import' });
    const v = (id: Parameters<typeof computeKpi>[0], comex: typeof brCountry) => computeKpi(id, { comex }, opts).value;
    expect(v('fob', brCountry)).toBeGreaterThan(0);
    expect(v('fob_yoy', brCountry)).not.toBeNull();
    expect(v('hhi', brCountry)).toBeGreaterThan(0);
    expect(v('price_per_kg', brCountry)).toBeCloseTo(0.5, 10); // mock: kg = 2 × FOB
    expect(v('freight_share', brCountry)).toBeCloseTo(0.1, 2);
    const share = v('share_itajai', brUrf)!;
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(1);
  });
});
