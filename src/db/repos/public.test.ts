/** Comex Stat, ANTAQ port calls, PTAX and reference data. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeKpi } from '@/domain/kpis/registry';
import { createTestDb, type TestDb } from '../testing';
import { seedReference } from '../seed';
import { ROUTES, routePath, routeByPort } from '../seed/routes';
import { comexRepo } from './comex';
import { fxRepo } from './fx';
import { portCallsRepo } from './portCalls';
import { referenceRepo } from './reference';

let db: TestDb;
beforeEach(async () => {
  db = await createTestDb();
});
afterEach(() => db.$client.close());

describe('comexRepo', () => {
  const S = 'urf_detail' as const;
  const rows = [
    { scope: S, ym: '2026-10', flow: 'import' as const, country_iso3: 'CHN', sh4: '8517', uf: 'SC', urf: '0000001', via: '01', fob_usd: 500, kg: 100, freight_usd: 40 },
    { scope: S, ym: '2026-10', flow: 'import' as const, country_iso3: 'USA', sh4: '8517', uf: 'SC', urf: '0000002', via: '01', fob_usd: 300, kg: 60, freight_usd: null },
    { scope: S, ym: '2026-11', flow: 'import' as const, country_iso3: 'ARG', sh4: null, uf: null, urf: null, via: null, fob_usd: 200.5, kg: 50 },
    { scope: S, ym: '2026-11', flow: 'export' as const, country_iso3: 'CHN', fob_usd: 999, kg: 1 },
  ];

  it('grava em centavos e devolve em US$ com o filtro de período pelo dia 1 do mês', async () => {
    await comexRepo(db).upsert(rows);
    const imp = await comexRepo(db).rows({ scope: S, flow: 'import', from: '2026-10-01', to: '2026-11-30' });
    expect(imp).toHaveLength(3);
    expect(imp.find((r) => r.country_iso3 === 'ARG')).toMatchObject({ scope: S, fob_usd: 200.5, sh4: null, freight_usd: null });
    expect(await comexRepo(db).rows({ scope: S, from: '2026-10-15', to: '2026-11-30' })).toHaveLength(2); // October starts before
    expect(computeKpi('hhi', { comex: imp }, { from: '2026-10-01', to: '2026-11-30' }).value).toBeCloseTo(
      ((500 / 1000.5) * 100) ** 2 + ((300 / 1000.5) * 100) ** 2 + ((200.5 / 1000.5) * 100) ** 2,
      6,
    );
  });

  it('recortes não se misturam: a mesma linha em outro scope é outra linha', async () => {
    await comexRepo(db).upsert(rows);
    await comexRepo(db).upsert([{ ...rows[0]!, scope: 'br_country' }]);
    expect(await comexRepo(db).rows({ scope: S })).toHaveLength(4);
    expect(await comexRepo(db).rows({ scope: 'br_country' })).toHaveLength(1);
    expect(await comexRepo(db).rows({ scope: 'city_detail' })).toEqual([]);
  });

  it('upsert é idempotente mesmo com colunas vazias e atualiza os valores', async () => {
    await comexRepo(db).upsert(rows);
    await comexRepo(db).upsert([{ ...rows[2]!, fob_usd: 210 }]);
    const all = await comexRepo(db).rows({ scope: S });
    expect(all).toHaveLength(4);
    expect(all.find((r) => r.country_iso3 === 'ARG')!.fob_usd).toBe(210);
  });

  it('agrega somas por coluna, maior FOB primeiro', async () => {
    await comexRepo(db).upsert([...rows, { scope: 'city_detail', ym: '2026-10', flow: 'import', municipality: '4208203', fob_usd: 7, kg: 1 }]);
    const byCountry = await comexRepo(db).aggregate({ scope: S, by: 'country_iso3', flow: 'import' });
    expect(byCountry.map((r) => [r.key, r.fob_usd, r.kg, r.rows])).toEqual([
      ['CHN', 500, 100, 1],
      ['USA', 300, 60, 1],
      ['ARG', 200.5, 50, 1],
    ]);
    const byMonth = await comexRepo(db).aggregate({ scope: S, by: 'ym', uf: 'SC', urf: '0000001', country: 'CHN', sh4: '8517' });
    expect(byMonth).toEqual([{ key: '2026-10', fob_usd: 500, kg: 100, freight_usd: 40, rows: 1 }]);
    expect((await comexRepo(db).aggregate({ scope: S, by: 'via', flow: 'export' }))[0]!.freight_usd).toBeNull();
    expect(await comexRepo(db).aggregate({ scope: 'city_detail', by: 'municipality', municipality: '4208203' })).toEqual([
      { key: '4208203', fob_usd: 7, kg: 1, freight_usd: null, rows: 1 },
    ]);
  });

  it('lastYm e replaceMonths: troca meses inteiros, removendo o que a fonte apagou', async () => {
    const repo = comexRepo(db);
    expect(await repo.lastYm(S, 'import')).toBeNull();
    await repo.upsert(rows);
    expect(await repo.lastYm(S, 'import')).toBe('2026-11');
    expect(await repo.lastYm(S, 'export')).toBe('2026-11');
    // Revision of October: only CHN remains, with a new value; November untouched.
    const n = await repo.replaceMonths(S, 'import', ['2026-10'], [{ ...rows[0]!, fob_usd: 550 }]);
    expect(n).toBe(1);
    const imp = await repo.rows({ scope: S, flow: 'import' });
    expect(imp.map((r) => [r.ym, r.country_iso3, r.fob_usd])).toEqual([
      ['2026-10', 'CHN', 550],
      ['2026-11', 'ARG', 200.5],
    ]);
    await expect(repo.replaceMonths(S, 'import', ['2026-10'], [rows[2]!])).rejects.toThrow(/fora do escopo/);
    expect(await repo.replaceMonths(S, 'export', [], [])).toBe(0);
  });
});

describe('portCallsRepo', () => {
  const calls = [
    { external_id: 'A1', port_locode: 'BRITJ', terminal_id: 'SUL', vessel: 'Navio 1', arrived_at: '2026-10-30T20:00:00-03:00', berthed_at: '2026-11-01T02:00:00-03:00', unberthed_at: '2026-11-02T02:00:00-03:00', cargo_tonnes: 1000 },
    { external_id: 'A2', port_locode: 'BRITJ', terminal_id: 'NORTE', arrived_at: '2026-11-10T08:00:00-03:00', berthed_at: '2026-11-10T20:00:00-03:00', cargo_tonnes: 500 },
    // 30/11 22:00 local = 01/12 01:00Z: still November in São Paulo.
    { external_id: 'A3', port_locode: 'BRNVT', terminal_id: 'NORTE', arrived_at: '2026-11-30T10:00:00-03:00', berthed_at: '2026-11-30T22:00:00-03:00' },
  ];

  it('lista por porto, terminal e período de atracação e alimenta a espera média', async () => {
    await portCallsRepo(db).upsert(calls);
    const nov = await portCallsRepo(db).list({ from: '2026-11-01', to: '2026-11-30' });
    expect(nov.map((c) => c.external_id)).toEqual(['A1', 'A2', 'A3']);
    expect(await portCallsRepo(db).list({ port: 'BRNVT' })).toHaveLength(1);
    expect(await portCallsRepo(db).list({ terminal: 'SUL' })).toHaveLength(1);
    expect(computeKpi('berth_wait', { port_calls: nov }, { from: '2026-11-01', to: '2026-11-30' }).value).toBeCloseTo((1.25 + 0.5 + 0.5) / 3, 10) // 30 h, 12 h, 12 h;
  });

  it('agrega por mês local e por terminal; upsert não duplica', async () => {
    await portCallsRepo(db).upsert(calls);
    await portCallsRepo(db).upsert([{ ...calls[1]!, cargo_tonnes: 700 }]);
    expect(await portCallsRepo(db).aggregate({ by: 'month' })).toEqual([{ key: '2026-11', calls: 3, cargo_tonnes: 1700 }]);
    expect(await portCallsRepo(db).aggregate({ by: 'terminal', port: 'BRITJ' })).toEqual([
      { key: 'NORTE', calls: 1, cargo_tonnes: 700 },
      { key: 'SUL', calls: 1, cargo_tonnes: 1000 },
    ]);
  });
});

describe('fxRepo', () => {
  it('usa a PTAX do dia ou do último dia anterior com cotação', async () => {
    await fxRepo(db).upsert([
      { date: '2026-11-20', currency: 'USD', buy: 5.7, sell: 5.71, source: 'bcb-ptax' },
      { date: '2026-11-23', currency: 'USD', buy: 5.77, sell: 5.78, source: 'bcb-ptax' },
      { date: '2026-11-23', currency: 'EUR', buy: 6.2, sell: 6.21, source: 'bcb-ptax' },
    ]);
    expect((await fxRepo(db).ptaxOn('2026-11-23'))!.sell).toBe(5.78);
    expect((await fxRepo(db).ptaxOn('2026-11-22'))!.date).toBe('2026-11-20'); // weekend → Friday
    expect((await fxRepo(db).ptaxOn('2026-11-24', 'EUR'))!.sell).toBe(6.21);
    expect(await fxRepo(db).ptaxOn('2026-11-19')).toBeNull();
    await fxRepo(db).upsert([{ date: '2026-11-23', currency: 'USD', buy: 5.8, sell: 5.81, source: 'bcb-ptax' }]);
    expect((await fxRepo(db).ptaxOn('2026-11-23'))!.sell).toBe(5.81);
  });
});

describe('referenceRepo e seeds fixos', () => {
  it('carrega portos, armadores genéricos, terminais e rotas com pontos de passagem em ordem', async () => {
    await seedReference(db);
    await seedReference(db); // idempotent
    const ref = referenceRepo(db);
    const ports = await ref.ports();
    expect(ports.map((p) => p.locode)).toEqual(expect.arrayContaining(['BRITJ', 'BRNVT', 'CNSHA']));
    expect((await ref.carriers()).map((c) => c.name)).toEqual(['Armador A', 'Armador B', 'Armador C', 'Armador D', 'Armador E', 'Armador F']);
    expect((await ref.terminals()).map((t) => t.name)).toEqual(['Terminal Norte', 'Terminal Sul']);
    const routes = await ref.routes();
    expect(routes).toHaveLength(ROUTES.length);
    const sha = routes.find((r) => r.port_locode === 'CNSHA')!;
    expect(sha.waypoints).toEqual(routeByPort('CNSHA')!.waypoints);
    expect(sha.contract_transit_days).toBe(38);
  });

  it('todo porto de rota existe e o caminho sai de Itajaí e chega ao porto', () => {
    for (const r of ROUTES) {
      const path = routePath(r);
      expect(path[0]).toEqual([-48.66, -26.9]);
      expect(path.at(-1)).toHaveLength(2);
      expect(path.length).toBe(r.waypoints.length + 2);
    }
  });

  it('upserts vazios não fazem nada', async () => {
    const ref = referenceRepo(db);
    await expect(Promise.all([ref.upsertPorts([]), ref.upsertCarriers([]), ref.upsertTerminals([]), ref.upsertRoutes([])])).resolves.toBeDefined();
    expect(await ref.ports()).toEqual([]);
  });
});
