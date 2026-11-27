import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { desc } from 'drizzle-orm';
import { validateCsv, type ImportKind } from '@/domain/import/specs';
import { createTestDb, type TestDb } from './testing';
import { seedReference } from './seed';
import { importBatch, loadImportContext } from './importCsv';
import { ingestion_runs } from './schema';
import { shipmentsRepo } from './repos/shipments';
import { containersRepo } from './repos/containers';
import { invoicesRepo } from './repos/invoices';
import { eventsRepo } from './repos/events';

let db: TestDb;
beforeEach(async () => {
  db = await createTestDb();
  await seedReference(db);
});
afterEach(() => db.$client.close());

/** Validates a template against the current database and imports it, like the server action. */
async function importTemplate(kind: ImportKind, actor = 'admin@exemplo.dev') {
  const r = validateCsv(kind, readFileSync(`data/templates/${kind}.csv`, 'utf8'), await loadImportContext(db));
  expect(r.errors).toEqual([]);
  return importBatch(db, kind, r.valid.map((v) => v.item), actor);
}

describe('importBatch', () => {
  it('importa os quatro modelos em ordem e liga tudo pelas chaves naturais', async () => {
    expect((await importTemplate('embarques')).rows).toBe(3);
    expect((await importTemplate('conteineres')).rows).toBe(3);
    expect((await importTemplate('eventos')).rows).toBe(4);
    expect((await importTemplate('faturas')).rows).toBe(2);
    const bk1 = (await shipmentsRepo(db).byBooking('BK-0001'))!;
    expect(bk1).toMatchObject({ source: 'csv', carrier_id: 'A', berthed_at: '2026-11-11T13:00:00.000Z' });
    expect((await containersRepo(db).byShipment(bk1.id)).map((c) => c.container_no)).toEqual(['YLMU1234565']);
    expect((await eventsRepo(db).byShipment(bk1.id)).map((e) => e.event)).toEqual(['berthed', 'declaration_registered', 'channel_assigned', 'released']);
    expect((await invoicesRepo(db).list()).map((i) => [i.invoice_no, i.amount_cents])).toEqual([
      ['INV-9001', 0],
      ['INV-9002', 42000],
    ]);
  });

  it('registra a execução com fonte csv e o usuário', async () => {
    const r = await importTemplate('embarques', 'renan@empresa.com.br');
    const [run] = await db.select().from(ingestion_runs).orderBy(desc(ingestion_runs.started_at));
    expect(run).toMatchObject({ id: r.runId, source: 'csv', actor: 'renan@empresa.com.br', status: 'ok', rows: 3 });
  });

  it('importar o mesmo arquivo de novo não duplica nada', async () => {
    await importTemplate('embarques');
    await importTemplate('embarques');
    expect((await shipmentsRepo(db).list({})).filter((s) => s.source === 'csv')).toHaveLength(3);
  });

  it('o contexto do banco recusa contêiner de embarque inexistente', async () => {
    const r = validateCsv('conteineres', readFileSync('data/templates/conteineres.csv', 'utf8'), await loadImportContext(db));
    expect(r.errors.map((e) => e.message)).toContain('embarque BK-0001 não encontrado (importe os embarques antes)');
  });

  it('falha no meio não grava nada e fica registrada como erro', async () => {
    await importTemplate('embarques');
    const items = validateCsv('conteineres', readFileSync('data/templates/conteineres.csv', 'utf8')).valid.map((v) => v.item);
    items[2] = { ...items[2]!, booking_ref: 'BK-NAO-EXISTE' };
    await expect(importBatch(db, 'conteineres', items, 'admin@exemplo.dev')).rejects.toThrow(/BK-NAO-EXISTE não encontrado/);
    expect(await containersRepo(db).open()).toEqual([]); // the two valid ones were rolled back too
    const [run] = await db.select().from(ingestion_runs).orderBy(desc(ingestion_runs.started_at));
    expect(run).toMatchObject({ status: 'error', error: 'embarque BK-NAO-EXISTE não encontrado' });
  });
});
