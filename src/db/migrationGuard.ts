/**
 * Migration lock for deployed databases (prompt 21). Before `pnpm db:migrate` runs in the staging/production build,
 * the pending migrations are read and any statement that can lose data or break the code still running in production
 * (DROP TABLE/COLUMN/SCHEMA, TRUNCATE, DELETE, ALTER COLUMN … TYPE, RENAME) stops the deploy — unless the migration's
 * tag is listed in ALLOW_DESTRUCTIVE_MIGRATIONS (an explicit, per-migration approval; docs/RUNBOOK.md §5).
 * Pending = journal entries newer than the last one recorded in drizzle.__drizzle_migrations (the same rule as
 * Drizzle's migrator), so what is checked is exactly what would run.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import type { DbHandle } from './client';
import { MIGRATIONS_DIR, runMigrations } from './migrate';

export type JournalEntry = { tag: string; when: number };

const DESTRUCTIVE: RegExp[] = [
  /\bdrop\s+(table|column|schema|view|materialized\s+view|type|sequence)\b/i,
  /\balter\s+table\s+\S+\s+drop\s+(?!constraint\b)(?!index\b)"?\w/i, // ALTER TABLE x DROP "col" (no COLUMN keyword)
  /\balter\s+column\s+\S+\s+(set\s+data\s+)?type\b/i,
  /\brename\b/i,
  /\btruncate\b/i,
  /\bdelete\s+from\b/i,
];

/** Statements of a migration file that are destructive (comments ignored). */
export function destructiveStatements(text: string): string[] {
  return text
    .split('--> statement-breakpoint')
    .map((s) =>
      s
        .split('\n')
        .filter((l) => !l.trim().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter((s) => s && DESTRUCTIVE.some((re) => re.test(s)));
}

export function readJournal(dir: string = MIGRATIONS_DIR): JournalEntry[] {
  const j = JSON.parse(readFileSync(join(dir, 'meta/_journal.json'), 'utf8')) as { entries: JournalEntry[] };
  return j.entries.map((e) => ({ tag: e.tag, when: e.when }));
}

export function pendingMigrations(entries: readonly JournalEntry[], lastApplied: number | null): JournalEntry[] {
  return entries.filter((e) => lastApplied === null || e.when > lastApplied);
}

/** `created_at` (the journal's `when`) of the last applied migration, or null on a fresh database. */
async function lastApplied(h: DbHandle): Promise<number | null> {
  const rows = (r: unknown) => (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as Record<string, unknown>[];
  const [reg] = rows(await h.db.execute(sql`select to_regclass('drizzle.__drizzle_migrations')::text as t`));
  if (!reg?.t) return null;
  const [m] = rows(await h.db.execute(sql`select max(created_at)::text as m from drizzle.__drizzle_migrations`));
  return m?.m ? Number(m.m) : null;
}

export type MigrationCheck = { pending: string[]; blocked: { tag: string; statements: string[] }[] };

export async function checkMigrations(h: DbHandle, { dir = MIGRATIONS_DIR, allow = '' }: { dir?: string; allow?: string } = {}): Promise<MigrationCheck> {
  const approved = new Set(allow.split(',').map((s) => s.trim()).filter(Boolean));
  const pending = pendingMigrations(readJournal(dir), await lastApplied(h));
  const blocked = pending
    .map((e) => ({ tag: e.tag, statements: destructiveStatements(readFileSync(join(dir, `${e.tag}.sql`), 'utf8')) }))
    .filter((b) => b.statements.length && !approved.has(b.tag));
  return { pending: pending.map((e) => e.tag), blocked };
}

/** Applies the pending migrations, or throws (touching nothing) when one is destructive and not approved. */
export async function guardedMigrate(h: DbHandle, opts: { dir?: string; allow?: string } = {}): Promise<{ applied: string[] }> {
  const check = await checkMigrations(h, opts);
  if (check.blocked.length) {
    const list = check.blocked.map((b) => `  ${b.tag}:\n${b.statements.map((s) => `    ${s.split('\n')[0]}`).join('\n')}`).join('\n');
    throw new Error(
      `Migração destrutiva pendente — o deploy parou sem tocar no banco:\n${list}\n` +
        `Revise o backup (docs/RUNBOOK.md §5) e aprove explicitamente com ALLOW_DESTRUCTIVE_MIGRATIONS=${check.blocked.map((b) => b.tag).join(',')}.`,
    );
  }
  if (check.pending.length) await runMigrations(h, opts.dir ?? MIGRATIONS_DIR);
  return { applied: check.pending };
}
