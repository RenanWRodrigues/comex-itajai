/**
 * The database of the running app (Server Components, server actions, API routes). One connection per process,
 * kept on globalThis so Next's dev reloads don't open a new PGlite each time.
 * With PGlite (development, e2e) it prepares itself: applies the migrations and, when empty, loads the reference
 * data and the deterministic simulation (CLAUDE.md: `pnpm dev` = PGlite + simulated data). Postgres is migrated by
 * the deploy (`pnpm db:migrate`), never here.
 */
import 'server-only';
import { todayLocal } from '@/domain/time';
import { appNow } from '@/lib/clock';
import { createDb, resolveDatabaseUrl, type Db, type DbHandle } from './client';
import { runMigrations } from './migrate';
import { ports, shipments } from './schema';
import { seedReference, seedSimulated } from './seed';

type Cached = { handle: DbHandle; ready: Promise<Db> };
/** `__comexTestDb`: set only by `withTestDb` (src/db/testing.ts) so route handlers under test read that database. */
const g = globalThis as typeof globalThis & { __comexDb?: Cached; __comexTestDb?: Db | undefined };

async function prepare(handle: DbHandle): Promise<Db> {
  if (handle.kind !== 'pglite') return handle.db;
  await runMigrations(handle);
  const [port] = await handle.db.select({ v: ports.locode }).from(ports).limit(1);
  if (!port) await seedReference(handle.db);
  const [ship] = await handle.db.select({ v: shipments.id }).from(shipments).limit(1);
  if (!ship && process.env.NODE_ENV !== 'production') await seedSimulated(handle.db, { today: todayLocal(appNow()) });
  return handle.db;
}

export function getDb(): Promise<Db> {
  if (g.__comexTestDb) return Promise.resolve(g.__comexTestDb);
  // Under Vitest, never fall back to the developer's database (.data/dev) or a DATABASE_URL: tests use withTestDb.
  if (process.env.VITEST) return Promise.reject(new Error('getDb() em teste sem banco de teste: use withTestDb/seededApiDb.'));
  if (!g.__comexDb) {
    const handle = createDb(resolveDatabaseUrl());
    const ready = prepare(handle).catch(async (e: unknown) => {
      // Do not keep a broken database for the life of the process: the next request tries again.
      delete g.__comexDb;
      await handle.close().catch(() => undefined);
      throw e;
    });
    g.__comexDb = { handle, ready };
  }
  return g.__comexDb.ready;
}
