/**
 * Test database (docs/TESTING.md): each test gets a fresh in-memory PGlite with all migrations applied —
 * no shared state between tests. Server/test code only.
 *
 * Booting PGlite (WASM) costs 1–2 s; loading a data directory snapshot costs ~0.3 s. So each worker migrates
 * one template database once, dumps it, and every createTestDb() starts a NEW database from that snapshot.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { runMigrations } from './migrate';
import * as schema from './schema';
import { sessionsRepo } from './repos/sessions';
import type { Db } from './client';

/** Per-test timeout for tests that seed the full simulation (PGlite is single-threaded WASM; parallel files compete). */
export const SEED_TIMEOUT = 60_000;

export type TestDb = PgliteDatabase<typeof schema> & { $client: PGlite };

let template: Promise<Blob> | null = null;

async function migratedSnapshot(): Promise<Blob> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await runMigrations({ db: db as unknown as Db, kind: 'pglite', close: () => client.close() });
  const dump = await client.dumpDataDir('none');
  await client.close();
  return dump;
}

export async function createTestDb(): Promise<TestDb> {
  template ??= migratedSnapshot();
  const client = new PGlite({ loadDataDir: await template });
  return drizzle(client, { schema });
}

const g = globalThis as typeof globalThis & { __comexTestDb?: Db | undefined };

/** Session tokens of the two test users (viewer@exemplo.dev, admin@exemplo.dev) — see seedTestSessions. */
export const TEST_SESSIONS = { viewer: 'test-session-viewer', admin: 'test-session-admin' } as const;

/** Opens the TEST_SESSIONS (valid for a year) in a test database. */
export async function seedTestSessions(db: TestDb | Db): Promise<void> {
  const repo = sessionsRepo(db as unknown as Db);
  await repo.createSession('viewer@exemplo.dev', 'viewer', 365, new Date(), TEST_SESSIONS.viewer);
  await repo.createSession('admin@exemplo.dev', 'admin', 365, new Date(), TEST_SESSIONS.admin);
}

/**
 * Runs `fn` with a fresh database and always closes it. While `fn` runs, that database is also the app's database
 * (`getDb()` in src/db/app.ts), so route handlers can be called directly in tests, and has the TEST_SESSIONS open.
 */
export async function withTestDb<T>(fn: (db: TestDb) => Promise<T>): Promise<T> {
  const db = await createTestDb();
  await seedTestSessions(db);
  const previous = g.__comexTestDb;
  g.__comexTestDb = db as unknown as Db;
  try {
    return await fn(db);
  } finally {
    g.__comexTestDb = previous;
    await db.$client.close();
  }
}
