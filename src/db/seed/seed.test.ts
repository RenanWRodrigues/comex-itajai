import { afterEach, expect, it } from 'vitest';
import { desc } from 'drizzle-orm';
import { createTestDb, SEED_TIMEOUT, type TestDb } from '../testing';
import { ingestion_runs } from '../schema';
import { seedSimulated } from './index';

let db: TestDb | undefined;
afterEach(async () => {
  await db?.$client.close();
  db = undefined;
});

it('registra a carga em ingestion_runs com fonte sim', { timeout: SEED_TIMEOUT }, async () => {
  db = await createTestDb();
  const s = await seedSimulated(db, { today: '2026-11-24', count: 60 });
  expect(s.shipments).toBe(60);
  const [run] = await db.select().from(ingestion_runs).orderBy(desc(ingestion_runs.started_at));
  expect(run).toMatchObject({ source: 'sim', status: 'ok', actor: 'seed:sim', rows: Object.values(s).reduce((a, b) => a + b, 0) });
  expect(run!.finished_at).toBeInstanceOf(Date);
});

it('marca a execução com erro e propaga a falha', { timeout: SEED_TIMEOUT }, async () => {
  db = await createTestDb();
  await db.execute('drop table shipment_events');
  await expect(seedSimulated(db, { today: '2026-11-24', count: 10 })).rejects.toThrow();
  const [run] = await db.select().from(ingestion_runs);
  expect(run).toMatchObject({ source: 'sim', status: 'error' });
  expect(run!.error).toBeTruthy();
});
