// Shared helpers for the database scripts. They do NOT load .env files: set DATABASE_URL in the environment,
// or the local PGlite folder (.data/dev) is used. The URL is never printed (it may contain a password).
import { mkdirSync } from 'node:fs';
import { createDb, isPglite, pgliteDataDir, resolveDatabaseUrl, type DbHandle } from '../src/db/client';

export function arg(name: string): string | undefined {
  const hit = process.argv.slice(2).find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return undefined;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : 'true';
}

export function openDb(): { handle: DbHandle; target: string } {
  const url = resolveDatabaseUrl();
  const dir = isPglite(url) ? pgliteDataDir(url) : undefined;
  if (dir) mkdirSync(dir, { recursive: true });
  const target = isPglite(url) ? `PGlite (${dir ?? 'memória'})` : 'Postgres (DATABASE_URL)';
  return { handle: createDb(url), target };
}

export async function main(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    // Drizzle's "Failed query" message carries every bound value (data): print the database's reason instead.
    const err = e as Error & { cause?: Error };
    console.error(`Erro: ${(err.cause?.message ?? err.message).slice(0, 300)}`);
    process.exitCode = 1;
  }
}
