/**
 * Database connection (ADR 0001): Postgres in production (Neon), PGlite in development and tests.
 * `DATABASE_URL`:
 *   - `pglite://memory`        in-memory PGlite (tests);
 *   - `pglite://./.data/dev`   PGlite stored in a local folder (development; ignored by git);
 *   - `postgres://…`           Postgres (production / staging).
 * Without DATABASE_URL, development falls back to `pglite://./.data/dev`; production refuses to start.
 * Never log the URL: it may carry the password (docs/SECURITY.md).
 */
import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import * as schema from './schema';

export type Schema = typeof schema;
/** Common type of both drivers: repositories accept either. */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

export type DbHandle = { db: Db; kind: 'pglite' | 'postgres'; close: () => Promise<void> };

export const DEFAULT_DEV_URL = 'pglite://./.data/dev';

export function resolveDatabaseUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.DATABASE_URL?.trim();
  if (url) return url;
  if (env.NODE_ENV === 'production') throw new Error('DATABASE_URL não definida em produção.');
  return DEFAULT_DEV_URL;
}

export function isPglite(url: string): boolean {
  return url.startsWith('pglite://');
}

/** Where a pglite:// URL keeps its data: undefined = memory. */
export function pgliteDataDir(url: string): string | undefined {
  const rest = url.slice('pglite://'.length);
  return rest === '' || rest === 'memory' ? undefined : rest;
}

export function createDb(url: string = resolveDatabaseUrl()): DbHandle {
  if (isPglite(url)) {
    const dir = pgliteDataDir(url);
    if (dir) mkdirSync(dir, { recursive: true }); // PGlite does not create the parent folders
    const client = dir ? new PGlite(dir) : new PGlite();
    return { db: drizzlePglite(client, { schema }) as unknown as Db, kind: 'pglite', close: () => client.close() };
  }
  if (!/^postgres(ql)?:\/\//.test(url)) throw new Error('DATABASE_URL deve começar com postgres://, postgresql:// ou pglite://');
  const client = postgres(url, { max: 5, prepare: false });
  return { db: drizzlePostgres(client, { schema }) as unknown as Db, kind: 'postgres', close: () => client.end() };
}
