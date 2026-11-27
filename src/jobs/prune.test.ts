import { afterEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@/db/testing';
import { seedReference } from '@/db/seed';
import { containersRepo } from '@/db/repos/containers';
import { declarationsRepo } from '@/db/repos/declarations';
import { invoicesRepo } from '@/db/repos/invoices';
import { shipmentsRepo } from '@/db/repos/shipments';
import { comexRepo } from '@/db/repos/comex';
import { ONE_TIER, ship } from '@/domain/testing/builders';
import { prune, retentionCutoff, retentionMonths } from './prune';

describe('regras de retenção', () => {
  it('limite é o mesmo dia N meses antes, ajustando o fim do mês', () => {
    expect(retentionCutoff('2026-11-24', 60)).toBe('2021-11-24');
    expect(retentionCutoff('2026-05-31', 3)).toBe('2026-02-28');
    expect(retentionCutoff('2028-05-31', 3)).toBe('2028-02-29');
    expect(retentionCutoff('2026-01-15', 1)).toBe('2025-12-15');
  });
  it('lê DATA_RETENTION_MONTHS com padrão de 60 meses e recusa valor inválido', () => {
    expect(retentionMonths({})).toBe(60);
    expect(retentionMonths({ DATA_RETENTION_MONTHS: ' ' })).toBe(60);
    expect(retentionMonths({ DATA_RETENTION_MONTHS: '24' })).toBe(24);
    expect(() => retentionMonths({ DATA_RETENTION_MONTHS: '0' })).toThrow(/entre 1 e 240/);
    expect(() => retentionMonths({ DATA_RETENTION_MONTHS: 'doze' })).toThrow(/entre 1 e 240/);
  });
});

describe('prune', () => {
  let db: TestDb;
  afterEach(() => db.$client.close());

  async function fixture() {
    db = await createTestDb();
    await seedReference(db);
    const ids = await shipmentsRepo(db).upsert([
      { ...ship({ etd: '2019-01-10T10:00:00-03:00', delivered_at: '2019-03-01T10:00:00-03:00' }), id: '00000000-0000-4000-8000-000000000001', booking_ref: 'OLD', source: 'sim' },
      { ...ship({ etd: '2019-01-10T10:00:00-03:00', delivered_at: '2026-01-05T10:00:00-03:00' }), id: '00000000-0000-4000-8000-000000000002', booking_ref: 'LATE', source: 'sim' },
      { ...ship({ etd: '2026-10-01T10:00:00-03:00' }), id: '00000000-0000-4000-8000-000000000003', booking_ref: 'NEW', source: 'sim' },
    ]);
    const c = (no: string, shipment: string | null, at: string) => ({
      container_no: no,
      shipment_id: shipment,
      type: '40HC' as const,
      discharged_at: at,
      gate_out_at: null,
      empty_returned_at: null,
      free_days_demurrage: 7,
      free_days_detention: 7,
      free_mode: 'separate' as const,
      tariff_tiers: ONE_TIER,
      source: 'sim' as const,
    });
    await containersRepo(db).upsert([
      c('YLMU1000006', ids.get('OLD')!, '2019-02-01T10:00:00-03:00'),
      c('YLMU1000011', null, '2019-02-01T10:00:00-03:00'), // orphan, old
      c('YLMU1000027', ids.get('NEW')!, '2026-11-01T10:00:00-03:00'),
    ]);
    await invoicesRepo(db).upsert([
      { invoice_no: 'I1', container_no: 'YLMU1000006', kind: 'demurrage', days: 1, amount_cents: 100, currency: 'USD', invoice_date: '2019-03-01', status: 'paga', source: 'sim' },
    ]);
    await declarationsRepo(db).upsert([
      { number: 'D-OLD', kind: 'DUIMP', shipment_id: null, registered_at: '2019-02-02T10:00:00-03:00', channel: 'verde', channel_at: null, released_at: null, source: 'sim' },
    ]);
    await comexRepo(db).upsert([{ scope: 'br_country', ym: '2018-01', flow: 'import', fob_usd: 1, kg: 1 }]);
    await db.execute(`insert into ingestion_runs (source, started_at) values ('csv', '2019-01-01T00:00:00Z'), ('csv', now())`);
  }

  it('em simulação só conta, sem apagar', async () => {
    await fixture();
    const r = await prune(db, { today: '2026-11-24', months: 60, dryRun: true });
    expect(r).toEqual({ cutoff: '2021-11-24', dryRun: true, shipments: 1, orphan_containers: 1, orphan_declarations: 1, ingestion_runs: 1 });
    expect(await shipmentsRepo(db).list({})).toHaveLength(3);
  });

  it('apaga o operacional antigo em cascata e mantém o recente e as estatísticas públicas', async () => {
    await fixture();
    const r = await prune(db, { today: '2026-11-24', months: 60 });
    expect(r).toMatchObject({ dryRun: false, shipments: 1, orphan_containers: 1, orphan_declarations: 1, ingestion_runs: 1 });
    expect((await shipmentsRepo(db).list({})).map((s) => s.booking_ref).sort()).toEqual(['LATE', 'NEW']); // LATE delivered in 2026
    expect((await containersRepo(db).open()).map((c) => c.container_no)).toEqual(['YLMU1000027']);
    expect(await invoicesRepo(db).list()).toEqual([]); // cascaded with its container
    expect(await comexRepo(db).rows({ scope: 'br_country' })).toHaveLength(1);
    const again = await prune(db, { today: '2026-11-24', months: 60 });
    expect(again).toMatchObject({ shipments: 0, orphan_containers: 0, orphan_declarations: 0, ingestion_runs: 0 });
  });
});
