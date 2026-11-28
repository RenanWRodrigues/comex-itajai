/** Test helpers for the API route handlers (test code only). */
import { afterAll, beforeAll } from 'vitest';
import { seedSimulated } from '@/db/seed';
import { createTestDb, type TestDb } from '@/db/testing';
import type { Db } from '@/db/client';
import { DEV_COOKIE } from '@/lib/auth/session';
import { todayLocal } from '@/domain/time';

/** GET request to `path` with the development session (`role`), or none with `role: null`. */
export function apiRequest(path: string, role: 'viewer' | 'admin' | null = 'viewer'): Request {
  return new Request(`http://localhost${path}`, role ? { headers: { cookie: `outro=1; ${DEV_COOKIE}=${role}` } } : {});
}

const g = globalThis as typeof globalThis & { __comexTestDb?: Db | undefined };

/**
 * One database per test FILE with the deterministic simulation around today (seeding per test would be too slow),
 * installed as the app database while the file runs. Read-only tests only.
 */
export function seededApiDb(count = 160): { db: () => TestDb } {
  let db: TestDb | undefined;
  beforeAll(async () => {
    db = await createTestDb();
    await seedSimulated(db, { today: todayLocal(), count });
    g.__comexTestDb = db as unknown as Db;
  }, 120_000);
  afterAll(async () => {
    g.__comexTestDb = undefined;
    await db?.$client.close();
  });
  return { db: () => db! };
}

/** Installs a fake database that fails every query (500 paths). Returns the restore function. */
export function installBrokenDb(message: string): () => void {
  const previous = g.__comexTestDb;
  const fail = () => {
    throw new Error(message);
  };
  g.__comexTestDb = new Proxy({}, { get: () => fail }) as unknown as Db;
  return () => {
    g.__comexTestDb = previous;
  };
}
