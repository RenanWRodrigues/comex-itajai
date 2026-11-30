import { afterEach, describe, expect, it } from 'vitest';
import { count, eq } from 'drizzle-orm';
import { createDb, type DbHandle } from './client';
import { prepareDeployedDb } from './deploy';
import { ingestion_runs, ports, routes, shipments } from './schema';
import { SEED_TIMEOUT } from './testing';

let h: DbHandle | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

const total = async (db: DbHandle['db'], t: typeof shipments | typeof ports | typeof routes) => (await db.select({ n: count() }).from(t))[0]!.n;

describe('prepareDeployedDb', () => {
  it('preview: migra e carrega a simulação no banco vazio, uma vez só', { timeout: SEED_TIMEOUT }, async () => {
    h = createDb('pglite://memory');
    const first = await prepareDeployedDb(h, 'preview', { today: '2026-11-24', count: 40 });
    expect(first.applied.length).toBeGreaterThan(0);
    expect(first.seeded).toBe(true);
    const n = await total(h.db, shipments);
    expect(n).toBeGreaterThan(0);

    const again = await prepareDeployedDb(h, 'preview', { today: '2026-11-24', count: 40 });
    expect(again).toEqual({ applied: [], seeded: false });
    expect(await total(h.db, shipments)).toBe(n);
  });

  it('staging e produção: só migram — dado simulado nunca entra', async () => {
    for (const env of ['staging', 'production'] as const) {
      h = createDb('pglite://memory');
      const r = await prepareDeployedDb(h, env, { today: '2026-11-24' });
      expect(r.seeded).toBe(false);
      expect(await total(h.db, shipments)).toBe(0);
      expect(await h.db.select().from(ingestion_runs).where(eq(ingestion_runs.source, 'sim'))).toEqual([]);
      await h.close();
      h = undefined;
    }
  });
});
