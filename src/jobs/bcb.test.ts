import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@/db/testing';
import { fxRepo } from '@/db/repos/fx';
import { createBcb } from '@/connectors/bcb/client';
import { mockBcb, rateFor } from '@/connectors/bcb/testing/msw';
import { toBrl } from '@/domain/fx';
import { ingestBcb, yearWindows } from './bcb';

const fastApi = () => createBcb({ sleep: async () => undefined, requestsPerMinute: 1e6 });

it('janelas por ano civil', () => {
  expect(yearWindows('2025-01-01', '2026-11-27')).toEqual([
    ['2025-01-01', '2025-12-31'],
    ['2026-01-01', '2026-11-27'],
  ]);
  expect(yearWindows('2026-11-22', '2026-11-27')).toEqual([['2026-11-22', '2026-11-27']]);
});

describe('ingestBcb', () => {
  const srv = mockBcb();
  beforeAll(() => srv.listen({ onUnhandledRequest: 'error' }));
  afterAll(() => srv.close());
  let db: TestDb;
  beforeEach(async () => {
    srv.requests.length = 0;
    db = await createTestDb();
  });
  afterEach(() => db.$client.close());

  it('primeira carga desde janeiro do ano anterior, dólar e euro, um valor por dia útil', async () => {
    const r = await ingestBcb(db, { now: '2026-11-27', api: fastApi() });
    const repo = fxRepo(db);
    expect(await repo.lastDate('USD')).toBe('2026-11-27');
    const nov = await repo.between('USD', '2026-11-16', '2026-11-27');
    expect(nov.map((x) => x.date)).not.toContain('2026-11-20'); // holiday
    expect(nov.map((x) => x.date)).not.toContain('2026-11-22'); // Sunday
    expect((await repo.between('EUR', '2026-11-23', '2026-11-23'))[0]!.sell).toBe(rateFor('2026-11-23', 'EUR')); // closing, not opening
    expect((await repo.between('USD', '2025-01-01', '2025-01-03'))[0]!.date).toBe('2025-01-02');
    expect(r.issues).toEqual([]);
    expect(r.rows).toBeGreaterThan(900);
  });

  it('carga histórica (bootstrap): `since` antecipa o início', async () => {
    await ingestBcb(db, { now: '2026-11-27', api: fastApi(), currencies: ['USD'], since: '2023-11-27' });
    expect((await fxRepo(db).between('USD', '2023-11-27', '2023-11-30'))[0]!.date).toBe('2023-11-27');
    expect(new URL(srv.requests[0]!).searchParams.get('@dataInicial')).toBe("'11-27-2023'");
  });

  it('é incremental e idempotente', async () => {
    await ingestBcb(db, { now: '2026-11-27', api: fastApi() });
    const count = async () => (await db.execute('select count(*)::int n from fx_rates')).rows[0];
    const n1 = await count();
    srv.requests.length = 0;
    await ingestBcb(db, { now: '2026-11-27', api: fastApi() });
    expect(await count()).toEqual(n1);
    // Second run re-reads only the last 5 days (one request per currency).
    expect(srv.requests).toHaveLength(2);
    expect(srv.requests.every((u) => new URL(u).searchParams.get('@dataInicial') === "'11-22-2026'")).toBe(true);
  });

  it('a conversão em reais usa as taxas gravadas (feriado → dia útil anterior)', async () => {
    await ingestBcb(db, { now: '2026-11-27', api: fastApi() });
    const rates = await fxRepo(db).between('USD', '2026-11-01', '2026-11-27');
    expect(toBrl(10_000, 'USD', '2026-11-20', rates)).toBe(Math.round(10_000 * rateFor('2026-11-19')));
    // Sunday 22/11 ← Saturday 21 (no quote) ← Friday 20 (holiday) → Thursday 19.
    expect((await fxRepo(db).ptaxOn('2026-11-22'))!.date).toBe('2026-11-19');
  });

  it('avisa quando a cotação mais recente está velha', async () => {
    const r = await ingestBcb(db, { now: '2026-11-27', api: fastApi(), currencies: ['USD'] });
    expect(r.issues).toEqual([]);
    const stale = await ingestBcb(db, { now: '2026-12-31', api: { ...fastApi(), ptax: async () => [] }, currencies: ['USD'] });
    expect(stale.issues).toEqual([
      expect.objectContaining({ rule: 'ptax_desatualizada', entity_key: 'USD', message: expect.stringMatching(/última cotação em 2026-11-27/) }),
    ]);
    const db2 = await createTestDb();
    const none = await ingestBcb(db2, { now: '2026-11-27', api: { ...fastApi(), ptax: async () => [] }, currencies: ['EUR'] });
    expect(none.issues![0]!.message).toBe('PTAX EUR: nenhuma cotação recebida.');
    await db2.$client.close();
  });

  it('erro 500 passageiro não derruba a ingestão', async () => {
    const flaky = mockBcb({ failFirst: 2 });
    srv.close();
    flaky.listen({ onUnhandledRequest: 'error' });
    try {
      await expect(ingestBcb(db, { now: '2026-11-27', api: fastApi(), currencies: ['USD'] })).resolves.toMatchObject({ issues: [] });
    } finally {
      flaky.close();
      srv.listen({ onUnhandledRequest: 'error' });
    }
  });
});
