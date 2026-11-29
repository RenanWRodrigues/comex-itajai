import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, withTestDb, type TestDb } from './testing';

it('aplica todas as migrações em banco vazio', async () => {
  const db = await createTestDb();
  const r = await db.execute(`select count(*)::int as n from information_schema.tables where table_schema = 'public'`);
  expect((r.rows[0] as { n: number }).n).toBeGreaterThanOrEqual(14);
  await db.$client.close();
});

it('withTestDb entrega um banco novo e sempre o fecha, mesmo com erro', async () => {
  let client: TestDb['$client'] | undefined;
  await expect(
    withTestDb(async (db) => {
      client = db.$client;
      await db.execute(`insert into users (email) values ('a@exemplo.com')`);
      throw new Error('falhou');
    }),
  ).rejects.toThrow('falhou');
  expect(client!.closed).toBe(true);
  // no state leaks between databases (each one only has the two TEST_SESSIONS users)
  const n = await withTestDb(async (db) => (await db.execute(`select count(*)::int as n from users where email = 'a@exemplo.com'`)).rows[0] as { n: number });
  expect(n.n).toBe(0);
});

describe('restrições do schema', () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
    await db.execute(`insert into ports values ('BRITJ','Itajaí',-26.9,-48.66,'BRA'), ('CNSHA','Xangai',31.2,121.5,'CHN')`);
  });
  afterAll(() => db.$client.close());

  it('recusa fluxo, origem e canal fora da lista', async () => {
    await expect(db.execute(`insert into shipments (booking_ref, flow, origin_locode, dest_locode, source) values ('X1','transit','CNSHA','BRITJ','sim')`)).rejects.toThrow();
    await expect(db.execute(`insert into shipments (booking_ref, flow, origin_locode, dest_locode, source) values ('X2','import','CNSHA','BRITJ','planilha')`)).rejects.toThrow();
    await expect(db.execute(`insert into customs_declarations (number, kind, channel, source) values ('D1','DUIMP','azul','sim')`)).rejects.toThrow();
  });

  it('recusa ATA anterior ao ATD e porto inexistente', async () => {
    await expect(
      db.execute(`insert into shipments (booking_ref, flow, origin_locode, dest_locode, source, atd, ata)
                  values ('X3','import','CNSHA','BRITJ','sim','2026-11-10T00:00:00Z','2026-11-01T00:00:00Z')`),
    ).rejects.toThrow();
    await expect(
      db.execute(`insert into shipments (booking_ref, flow, origin_locode, dest_locode, source) values ('X4','import','ZZZZZ','BRITJ','sim')`),
    ).rejects.toThrow();
    await expect(
      db.execute(`insert into shipments (booking_ref, flow, origin_locode, dest_locode, source) values ('OK1','import','CNSHA','BRITJ','sim')`),
    ).resolves.toBeDefined();
  });

  it('booking_ref é único', async () => {
    await db.execute(`insert into shipments (booking_ref, flow, origin_locode, dest_locode, source) values ('DUP','import','CNSHA','BRITJ','sim')`);
    await expect(
      db.execute(`insert into shipments (booking_ref, flow, origin_locode, dest_locode, source) values ('DUP','import','CNSHA','BRITJ','sim')`),
    ).rejects.toThrow();
  });

  it('comex_monthly não duplica linhas com colunas vazias (NULLS NOT DISTINCT)', async () => {
    const row = `('urf_detail','2026-10','import','CHN','8517',null,null,'01',100,10)`;
    const cols = '(scope, ym, flow, country_iso3, sh4, uf, urf, via, fob_cents, kg)';
    await db.execute(`insert into comex_monthly ${cols} values ${row}`);
    await expect(db.execute(`insert into comex_monthly ${cols} values ${row}`)).rejects.toThrow();
    // Same line in another scope is a different row; an unknown scope is refused.
    await db.execute(`insert into comex_monthly ${cols} values ${row.replace("'urf_detail'", "'br_country'")}`);
    await expect(db.execute(`insert into comex_monthly ${cols} values ${row.replace("'urf_detail'", "'mundo'")}`)).rejects.toThrow();
  });

  it('guarda dinheiro em centavos inteiros e instantes com fuso', async () => {
    const r = await db.execute(
      `select data_type from information_schema.columns where table_name = 'demurrage_invoices' and column_name = 'amount_cents'`,
    );
    expect((r.rows[0] as { data_type: string }).data_type).toBe('bigint');
    const t = await db.execute(`select data_type from information_schema.columns where table_name = 'shipments' and column_name = 'atd'`);
    expect((t.rows[0] as { data_type: string }).data_type).toBe('timestamp with time zone');
  });
});
