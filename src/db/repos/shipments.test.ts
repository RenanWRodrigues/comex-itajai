import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeKpi } from '@/domain/kpis/registry';
import { inPeriod } from '@/domain/time';
import { createTestDb, SEED_TIMEOUT, type TestDb } from '../testing';
import { seedSimulated } from '../seed';
import { simulate } from '../seed/simulate';
import { shipmentsRepo } from './shipments';

it('filtra por fluxo, período e armador', { timeout: SEED_TIMEOUT }, async () => {
  const db = await createTestDb();
  await seedSimulated(db, { seed: 1, today: '2026-11-24' });
  const rows = await shipmentsRepo(db).list({ flow: 'import', from: '2026-09-01', to: '2026-11-24', carrier: 'B' });
  expect(rows.length).toBeGreaterThan(0);
  rows.forEach((r) => {
    expect(r.flow).toBe('import');
    expect(r.carrier_id).toBe('B');
  });
  await db.$client.close();
});

it('upsert é idempotente', { timeout: SEED_TIMEOUT }, async () => {
  const db = await createTestDb();
  await seedSimulated(db, { seed: 1, today: '2026-11-24' });
  const n1 = (await shipmentsRepo(db).list({})).length;
  await seedSimulated(db, { seed: 1, today: '2026-11-24' });
  expect((await shipmentsRepo(db).list({})).length).toBe(n1);
  await db.$client.close();
});

describe('shipmentsRepo sobre o seed', () => {
  const today = '2026-11-24';
  const sim = simulate({ seed: 1, today });
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
    await seedSimulated(db, { seed: 1, today });
  });
  afterAll(() => db.$client.close());

  it('devolve linhas do domínio com instantes ISO e todos os campos', async () => {
    const [r] = await shipmentsRepo(db).list({ route: 'CNSHA', flow: 'import' });
    const mem = sim.shipments.find((s) => s.booking_ref === r!.booking_ref)!;
    expect(r).toMatchObject({
      id: mem.id,
      flow: mem.flow,
      carrier_id: mem.carrier_id,
      terminal_id: mem.terminal_id,
      promised_date: mem.promised_date,
      etd: mem.etd,
      atd: mem.atd,
      ata: mem.ata,
      delivered_at: mem.delivered_at,
      teus: mem.teus,
      source: 'sim',
    });
  });

  it('o período pega quem tem qualquer marco dentro dele', async () => {
    const f = { from: '2026-10-01', to: '2026-10-31' };
    const rows = await shipmentsRepo(db).list(f);
    const expected = sim.shipments.filter((s) =>
      [s.etd, s.atd, s.ata, s.delivered_at, s.promised_date].some((d) => inPeriod(d, f.from, f.to)),
    );
    expect(rows.map((r) => r.booking_ref).sort()).toEqual(expected.map((s) => s.booking_ref).sort());
  });

  it('KPIs calculados sobre o banco batem com os calculados sobre a simulação', async () => {
    const opts = { from: '2026-08-27', to: today };
    const rows = await shipmentsRepo(db).list(opts);
    for (const id of ['otif', 'otd', 'schedule_reliability', 'rollover_rate', 'lead_time', 'transit_real'] as const) {
      expect(computeKpi(id, { shipments: rows }, opts).value, id).toBeCloseTo(computeKpi(id, { shipments: sim.shipments }, opts).value!, 10);
    }
  });

  it('traz os marcos de atracação, contêiner e declaração para as etapas', async () => {
    const rows = await shipmentsRepo(db).list({ flow: 'import', from: '2026-08-27', to: today });
    const done = rows.find((r) => r.delivered_at)!;
    for (const m of ['berthed_at', 'discharged_at', 'registered_at', 'channel_at', 'released_at', 'gate_out_at'] as const) {
      expect(done[m], m).toBeTruthy();
    }
    const order = [done.atd, done.ata, done.berthed_at, done.discharged_at, done.registered_at, done.released_at, done.gate_out_at, done.delivered_at];
    expect([...order].sort()).toEqual(order);
    const stages = computeKpi('stage_breakdown', { shipments: rows }, { from: '2026-08-27', to: today });
    expect((stages.detail as { stages: { mean: number | null }[] }).stages.every((s) => s.mean !== null && s.mean >= 0)).toBe(true);
  });

  it('filtra por terminal, porto e rota', async () => {
    const repo = shipmentsRepo(db);
    expect((await repo.list({ terminal: 'SUL' })).every((r) => r.terminal_id === 'SUL')).toBe(true);
    const port = await repo.list({ port: 'NLRTM' });
    expect(port.length).toBeGreaterThan(0);
    expect(port.every((r) => r.origin_locode === 'NLRTM' || r.dest_locode === 'NLRTM')).toBe(true);
    const route = await repo.list({ route: 'NLRTM' });
    expect(route.every((r) => (r.flow === 'import' ? r.origin_locode : r.dest_locode) === 'NLRTM')).toBe(true);
  });

  it('busca pela reserva', async () => {
    expect((await shipmentsRepo(db).byBooking('SIM-00001'))!.booking_ref).toBe('SIM-00001');
    expect(await shipmentsRepo(db).byBooking('NAO-EXISTE')).toBeNull();
  });

  it('upsert atualiza a linha existente pela reserva', async () => {
    const repo = shipmentsRepo(db);
    const before = (await repo.byBooking('SIM-00002'))!;
    const ids = await repo.upsert([{ ...before, id: '00000000-0000-4000-8000-000000000000', rolled: !before.rolled }]);
    expect(ids.get('SIM-00002')).toBe(before.id); // keeps its id
    expect((await repo.byBooking('SIM-00002'))!.rolled).toBe(!before.rolled);
    await repo.upsert([before]);
  });
});
