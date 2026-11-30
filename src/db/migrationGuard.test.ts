import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createDb, type DbHandle } from './client';
import { checkMigrations, destructiveStatements, guardedMigrate, pendingMigrations, readJournal } from './migrationGuard';
import { MIGRATIONS_DIR } from './migrate';

describe('destructiveStatements', () => {
  it('aponta o que perde dados ou quebra o código em produção', () => {
    const found = destructiveStatements(
      [
        'DROP TABLE "x";',
        'ALTER TABLE "a" DROP COLUMN "b";',
        'alter table "a" alter column "c" set data type integer;',
        'ALTER TABLE "a" ALTER COLUMN "c" TYPE bigint USING c::bigint;',
        'ALTER TABLE "a" RENAME COLUMN "d" TO "e";',
        'ALTER TABLE "a" RENAME TO "b";',
        'TRUNCATE "a";',
        'DELETE FROM "a" WHERE true;',
        'DROP SCHEMA "s" CASCADE;',
      ].join('--> statement-breakpoint\n'),
    );
    expect(found).toHaveLength(9);
  });

  it('não acusa mudanças aditivas nem troca de índice/constraint', () => {
    expect(
      destructiveStatements(
        [
          'CREATE TABLE "x" ("id" text PRIMARY KEY);',
          'ALTER TABLE "a" ADD COLUMN "s" text DEFAULT \'w\' NOT NULL;',
          'ALTER TABLE "comex_monthly" DROP CONSTRAINT "comex_monthly_natural";',
          'DROP INDEX "comex_ym_idx";',
          'CREATE INDEX "i" ON "a" ("deleted_at");',
          '-- DROP TABLE "comentario";',
        ].join('--> statement-breakpoint\n'),
      ),
    ).toEqual([]);
  });

  it('as migrações já existentes do projeto não são destrutivas', () => {
    for (const e of readJournal(MIGRATIONS_DIR)) {
      expect(destructiveStatements(readFileSync(join(MIGRATIONS_DIR, `${e.tag}.sql`), 'utf8')), e.tag).toEqual([]);
    }
  });
});

describe('pendingMigrations', () => {
  const entries = [
    { tag: '0000_a', when: 100 },
    { tag: '0001_b', when: 200 },
    { tag: '0002_c', when: 300 },
  ];
  it('banco novo: todas', () => expect(pendingMigrations(entries, null).map((e) => e.tag)).toEqual(['0000_a', '0001_b', '0002_c']));
  it('só as posteriores à última aplicada (mesma regra do migrador do Drizzle)', () => {
    expect(pendingMigrations(entries, 200).map((e) => e.tag)).toEqual(['0002_c']);
    expect(pendingMigrations(entries, 300)).toEqual([]);
  });
});

describe('guardedMigrate (PGlite)', () => {
  let dir: string;
  let h: DbHandle;
  const tag = '9999_drop_routes_contract';

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'mig-'));
    cpSync(MIGRATIONS_DIR, dir, { recursive: true });
    h = createDb('pglite://memory');
    // Applies the project's migrations first (all additive), then adds a destructive one on top.
    await guardedMigrate(h, { dir });
    const journal = JSON.parse(readFileSync(join(dir, 'meta/_journal.json'), 'utf8')) as { entries: { idx: number; when: number; tag: string }[] };
    const last = journal.entries.at(-1)!;
    journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1000, tag });
    writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify(journal));
    writeFileSync(join(dir, `${tag}.sql`), 'ALTER TABLE "routes" DROP COLUMN "contract_transit_days";');
  });
  afterAll(async () => {
    await h.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('lista só a migração nova e a marca como destrutiva', async () => {
    const r = await checkMigrations(h, { dir });
    expect(r.pending).toEqual([tag]);
    expect(r.blocked).toEqual([{ tag, statements: ['ALTER TABLE "routes" DROP COLUMN "contract_transit_days";'] }]);
  });

  it('recusa sem aprovação e não toca no banco', async () => {
    await expect(guardedMigrate(h, { dir })).rejects.toThrow(/ALLOW_DESTRUCTIVE_MIGRATIONS=9999_drop_routes_contract/);
    const cols = await h.db.execute(sql`select column_name from information_schema.columns where table_name = 'routes' and column_name = 'contract_transit_days'`);
    expect(Array.isArray(cols) ? cols : (cols as { rows: unknown[] }).rows).toHaveLength(1);
  });

  it('aplica com a aprovação explícita pelo nome', async () => {
    const r = await guardedMigrate(h, { dir, allow: ' 0001_x , 9999_drop_routes_contract' });
    expect(r.applied).toEqual([tag]);
    expect((await checkMigrations(h, { dir })).pending).toEqual([]);
  });
});
