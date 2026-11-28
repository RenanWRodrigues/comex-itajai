import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createTestDb, type TestDb } from '@/db/testing';
import { seedReference } from '@/db/seed';
import { qualityRepo } from '@/db/repos/quality';
import { containers, data_quality_issues, ingestion_runs, ports, shipments } from '@/db/schema';
import { freshnessAll } from '../freshness';
import { defaultFreshSources, runQuality } from './run';

const NOW = '2026-11-24T09:00:00-03:00';

describe('runQuality', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createTestDb();
    await seedReference(db);
    const [a, b] = (await db.select({ l: ports.locode }).from(ports)).map((p) => p.l);
    const [s] = await db.insert(shipments).values({ booking_ref: 'BK-1', flow: 'import', carrier_id: 'A', origin_locode: b!, dest_locode: a!, source: 'sim' }).returning({ id: shipments.id });
    await db.insert(containers).values([
      // gate-out before discharge → temporal_order (error)
      { container_no: 'AAAU0000001', shipment_id: s!.id, type: '40HC' as const, discharged_at: new Date('2026-11-10T10:00:00-03:00'), gate_out_at: new Date('2026-11-09T10:00:00-03:00'), free_days_demurrage: 5, free_days_detention: 5, tariff_tiers: [], source: 'sim' as const },
      // no shipment → container_sem_embarque (warning)
      { container_no: 'BBBU0000002', shipment_id: null, type: '20DC' as const, free_days_demurrage: 5, free_days_detention: 5, tariff_tiers: [], source: 'sim' as const },
    ]);
    await db.insert(ingestion_runs).values({ source: 'bcb', status: 'ok', started_at: new Date('2026-11-23T14:00:00-03:00'), finished_at: new Date('2026-11-23T14:05:00-03:00') });
  });
  afterEach(() => db.$client.close());

  const open = () => qualityRepo(db).open();

  it('grava os problemas com severidade e registra a execução', async () => {
    const r = await runQuality(db, { now: NOW, sources: ['bcb', 'csv'] });
    const rows = await open();
    expect(rows.map((x) => [x.rule, x.severity, x.entity_key]).sort()).toEqual([
      ['container_sem_embarque', 'warning', 'BBBU0000002'],
      ['fonte_atrasada', 'warning', 'csv'],
      ['temporal_order', 'error', 'AAAU0000001'],
    ]);
    expect(r).toMatchObject({ opened: 3, kept: 0, resolved: 0 });
    const [run] = await db.select().from(ingestion_runs).where(eq(ingestion_runs.id, r.runId));
    expect(run).toMatchObject({ source: 'quality', status: 'ok', rows: 3 });
  });

  it('na segunda execução mantém os abertos e resolve o que foi corrigido, sem duplicar', async () => {
    await runQuality(db, { now: NOW, sources: ['bcb'] });
    await db.update(containers).set({ gate_out_at: new Date('2026-11-11T10:00:00-03:00') }).where(eq(containers.container_no, 'AAAU0000001'));
    const r = await runQuality(db, { now: '2026-11-24T10:00:00-03:00', sources: ['bcb'] });
    expect(r).toMatchObject({ opened: 0, kept: 1, resolved: 1 });
    expect((await open()).map((x) => x.rule)).toEqual(['container_sem_embarque']);
    const resolved = await db.select().from(data_quality_issues).where(and(eq(data_quality_issues.rule, 'temporal_order')));
    expect(resolved[0]!.resolved_at).not.toBeNull();
  });

  it('não mexe nos problemas registrados pelas ingestões', async () => {
    await db.insert(data_quality_issues).values({ source: 'bcb', entity: 'fx_rate', rule: 'sem_cotacao', message: 'x' });
    await runQuality(db, { now: NOW, sources: [] });
    const bcb = await qualityRepo(db, 'bcb').open();
    expect(bcb).toHaveLength(1);
  });

  it('em falha grava status error e repassa o erro', async () => {
    await db.$client.exec('drop table demurrage_invoices cascade');
    await expect(runQuality(db, { now: NOW, sources: [] })).rejects.toThrow();
    const [run] = await db.select().from(ingestion_runs).where(eq(ingestion_runs.source, 'quality'));
    expect(run).toMatchObject({ status: 'error' });
    expect(run!.error).toBeTruthy();
  });
});

describe('freshnessAll', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createTestDb();
  });
  afterEach(() => db.$client.close());

  it('usa a última ingestão com sucesso de cada fonte; erros e outras fontes não contam', async () => {
    await db.insert(ingestion_runs).values([
      { source: 'bcb', status: 'ok', finished_at: new Date('2026-11-18T14:00:00-03:00') },
      { source: 'bcb', status: 'ok', finished_at: new Date('2026-11-23T14:00:00-03:00') },
      { source: 'bcb', status: 'error', finished_at: new Date('2026-11-24T14:00:00-03:00') },
      { source: 'comexstat', status: 'error', finished_at: new Date('2026-11-24T07:00:00-03:00') },
    ]);
    const r = await freshnessAll(db, NOW, ['bcb', 'comexstat']);
    expect(r[0]).toMatchObject({ source: 'bcb', status: 'ok', lastSuccess: new Date('2026-11-23T14:00:00-03:00').toISOString() });
    expect(r[1]).toMatchObject({ source: 'comexstat', status: 'never', lastSuccess: null });
  });

  it('Siscomex só entra na verificação quando está ligado', () => {
    expect(defaultFreshSources({})).toEqual(['bcb', 'comexstat', 'csv']);
    expect(defaultFreshSources({ SISCOMEX_ENABLED: 'true' })).toContain('siscomex');
  });
});
