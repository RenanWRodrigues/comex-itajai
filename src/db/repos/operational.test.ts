/** Containers, declarations, events and invoices over the simulated seed. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeKpi } from '@/domain/kpis/registry';
import { inPeriod } from '@/domain/time';
import { createTestDb, type TestDb } from '../testing';
import { seedSimulated } from '../seed';
import { simulate } from '../seed/simulate';
import { containersRepo } from './containers';
import { declarationsRepo } from './declarations';
import { eventsRepo } from './events';
import { invoicesRepo } from './invoices';

const today = '2026-11-24';
const now = '2026-11-24T12:00:00-03:00';
const sim = simulate({ seed: 3, today });
let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
  await seedSimulated(db, { seed: 3, today });
});
afterAll(() => db.$client.close());

describe('containersRepo', () => {
  const period = { from: '2026-08-27', to: today };

  it('open() são os descarregados sem devolução do vazio', async () => {
    const open = await containersRepo(db).open();
    const expected = sim.containers.filter((c) => c.discharged_at && !c.empty_returned_at);
    expect(open.map((c) => c.container_no).sort()).toEqual(expected.map((c) => c.container_no).sort());
    expect(open.every((c) => c.carrier_id)).toBe(true);
  });

  it('closedInPeriod() tem saída ou devolução no período e exige período', async () => {
    const rows = await containersRepo(db).closedInPeriod(period);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((c) => inPeriod(c.gate_out_at, period.from, period.to) || inPeriod(c.empty_returned_at, period.from, period.to))).toBe(true);
    expect(() => containersRepo(db).closedInPeriod({})).toThrow(/precisa de um período/);
  });

  it('KPIs de D&D sobre forPeriod() batem com a simulação', async () => {
    const rows = await containersRepo(db).forPeriod(period);
    const opts = { ...period, today: now };
    for (const id of ['dd_cost', 'dd_days', 'dd_incidence', 'free_time_usage', 'containers_at_risk', 'dd_cost_per_teu'] as const) {
      expect(computeKpi(id, { containers: rows }, opts).value, id).toBeCloseTo(computeKpi(id, { containers: sim.containers }, opts).value!, 9);
    }
  });

  it('filtra por armador, terminal e rota e lista por embarque', async () => {
    const repo = containersRepo(db);
    expect((await repo.open({ carrier: 'C' })).every((c) => c.carrier_id === 'C')).toBe(true);
    expect((await repo.open({ terminal: 'NORTE' })).every((c) => c.terminal_id === 'NORTE')).toBe(true);
    expect((await repo.forPeriod({ ...period, flow: 'export' }))).toEqual([]); // D&D is import-only here
    const viaRoute = await repo.closedInPeriod({ ...period, route: 'CNSHA', port: 'CNSHA' });
    expect(viaRoute.length).toBeGreaterThan(0);
    const one = sim.containers[0]!;
    expect((await repo.byShipment(one.shipment_id)).map((c) => c.container_no)).toContain(one.container_no);
  });
});

describe('declarationsRepo, eventsRepo e invoicesRepo', () => {
  it('declarações por embarque e por período, com o tempo de desembaraço igual ao da simulação', async () => {
    const d = sim.declarations[0]!;
    expect((await declarationsRepo(db).byShipment(d.shipment_id))[0]).toMatchObject({ number: d.number, channel: d.channel });
    const f = { from: '2026-08-27', to: today, flow: 'import' as const };
    const rows = await declarationsRepo(db).list(f);
    const importIds = new Set(sim.shipments.filter((s) => s.flow === 'import').map((s) => s.id));
    const mem = sim.declarations.filter((x) => importIds.has(x.shipment_id));
    expect(computeKpi('clearance_time', { declarations: rows }, f).value).toBeCloseTo(computeKpi('clearance_time', { declarations: mem }, f).value!, 10);
    expect((await declarationsRepo(db).list({ carrier: 'A', terminal: 'SUL' })).every((x) => x.carrier_id === 'A')).toBe(true);
  });

  it('eventos em ordem e upsert sem duplicar', async () => {
    const e = sim.events[0]!;
    const before = await eventsRepo(db).byShipment(e.shipment_id);
    expect(before.map((x) => x.occurred_at)).toEqual([...before.map((x) => x.occurred_at)].sort());
    await eventsRepo(db).upsert([{ ...e, note: 'berço 2' }]);
    const after = await eventsRepo(db).byShipment(e.shipment_id);
    expect(after).toHaveLength(before.length);
    expect(after.find((x) => x.event === e.event)!.note).toBe('berço 2');
  });

  it('faturas por período, status e armador, em centavos', async () => {
    const all = await invoicesRepo(db).list();
    expect(all).toHaveLength(sim.invoices.length);
    expect(all.every((i) => Number.isInteger(i.amount_cents))).toBe(true);
    const open = await invoicesRepo(db).list({ status: 'aberta', from: '2026-10-01', to: today });
    expect(open.every((i) => i.status === 'aberta' && i.invoice_date >= '2026-10-01')).toBe(true);
    expect((await invoicesRepo(db).list({ carrier: 'E', terminal: 'SUL' })).every((i) => i.carrier_id === 'E')).toBe(true);
  });
});
