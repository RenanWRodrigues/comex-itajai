import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@/db/testing';
import { seedReference } from '@/db/seed';
import { alerts_sent, containers, ports, shipments } from '@/db/schema';
import { createLogger } from '@/lib/log';
import type { AlertMessage } from './notify';
import { alertMessage, alertThreshold, runAlerts } from './alerts';

const log = createLogger({ level: 'silent' });

describe('runAlerts', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createTestDb();
    await seedReference(db);
    const [a, b] = (await db.select({ l: ports.locode }).from(ports)).map((p) => p.l);
    const ship = async (ref: string, carrier: string) =>
      (await db.insert(shipments).values({ booking_ref: ref, flow: 'import', carrier_id: carrier, origin_locode: b!, dest_locode: a!, source: 'sim' }).returning({ id: shipments.id }))[0]!.id;
    const sA = await ship('BK-A', 'A');
    const sB = await ship('BK-B', 'B');
    const box = (no: string, shipment_id: string, discharged: string) => ({
      container_no: no,
      shipment_id,
      type: '40HC' as const,
      discharged_at: new Date(discharged),
      free_days_demurrage: 5,
      free_days_detention: 5,
      tariff_tiers: [{ from: 1, to: null, rate_cents: 10000 }],
      source: 'sim' as const,
    });
    await db.insert(containers).values([
      box('AAAU0000001', sA, '2026-11-20T10:00:00-03:00'),
      box('AAAU0000002', sA, '2026-11-20T10:00:00-03:00'),
      box('BBBU0000003', sB, '2026-11-20T10:00:00-03:00'),
      box('BBBU0000004', sB, '2026-11-24T08:00:00-03:00'), // free time still ample: not at risk
    ]);
  });
  afterEach(() => db.$client.close());

  const collect = () => {
    const sent: AlertMessage[] = [];
    return { sent, notify: async (m: AlertMessage) => void sent.push(m) };
  };

  it('envia um alerta por contêiner por dia e agrupa por armador', async () => {
    const { sent, notify } = collect();
    const r1 = await runAlerts(db, { now: '2026-11-24T09:00:00-03:00', notify, log, threshold: 3 });
    await runAlerts(db, { now: '2026-11-24T10:00:00-03:00', notify, log, threshold: 3 });
    expect(sent).toHaveLength(2); // A e outro armador, sem repetir na segunda execução
    expect(r1).toEqual({ atRisk: 3, messages: 2, failed: 0 });
    expect(sent.map((m) => (m.text.match(/•/g) ?? []).length).sort()).toEqual([1, 2]);
    expect(sent.some((m) => m.text.includes('BBBU0000004'))).toBe(false);
  });

  it('no dia seguinte avisa de novo', async () => {
    const { sent, notify } = collect();
    await runAlerts(db, { now: '2026-11-24T09:00:00-03:00', notify, log, threshold: 3 });
    await runAlerts(db, { now: '2026-11-25T09:00:00-03:00', notify, log, threshold: 3 });
    expect(sent).toHaveLength(4);
  });

  it('se o envio falha nada é marcado e a próxima execução tenta de novo', async () => {
    const failing = async () => {
      throw new Error('fora do ar');
    };
    expect(await runAlerts(db, { now: '2026-11-24T09:00:00-03:00', notify: failing, log, threshold: 3 })).toEqual({ atRisk: 3, messages: 0, failed: 2 });
    expect(await db.select().from(alerts_sent)).toEqual([]);
    const { sent, notify } = collect();
    await runAlerts(db, { now: '2026-11-24T10:00:00-03:00', notify, log, threshold: 3 });
    expect(sent).toHaveLength(2);
  });

  it('cada canal tem seu próprio controle de repetição', async () => {
    const count = { email: 0, teams: 0 };
    const notifiers = [
      { channel: 'email', send: async () => void count.email++ },
      { channel: 'teams', send: async () => void count.teams++ },
    ];
    await runAlerts(db, { now: '2026-11-24T09:00:00-03:00', notifiers, log, threshold: 3 });
    expect(count).toEqual({ email: 2, teams: 2 });
    expect(await db.select().from(alerts_sent)).toHaveLength(6);
  });

  it('sem canal configurado só registra no log', async () => {
    expect(await runAlerts(db, { now: '2026-11-24T09:00:00-03:00', notifiers: [], log, threshold: 3 })).toEqual({ atRisk: 3, messages: 0, failed: 0 });
  });
});

describe('alertThreshold e mensagem', () => {
  it('padrão 3; aceita 0–30; rejeita o resto', () => {
    expect(alertThreshold({})).toBe(3);
    expect(alertThreshold({ ALERT_THRESHOLD: '0' })).toBe(0);
    for (const bad of ['-1', 'abc', '31', '2.5']) expect(() => alertThreshold({ ALERT_THRESHOLD: bad })).toThrow(/ALERT_THRESHOLD/);
  });

  it('ordena do mais urgente, conta os excedidos e mostra o custo do próximo dia', () => {
    const m = alertMessage(
      'Armador A',
      [
        { container_no: 'X2', carrier_id: 'A', terminal_id: 'T1', remaining: 2, nextDayCents: 0, currency: 'USD' },
        { container_no: 'X1', carrier_id: 'A', terminal_id: null, remaining: -1, nextDayCents: 15000, currency: 'BRL' },
        { container_no: 'X3', carrier_id: 'A', terminal_id: 'T1', remaining: 0, nextDayCents: 10000, currency: 'USD' },
      ],
      '2026-11-24',
    );
    expect(m.subject).toBe('Free time: 3 contêiner(es) do Armador A em risco (1 já excedido(s))');
    const lines = m.text.split('\n');
    expect(lines[0]).toContain('24/11/2026');
    expect(lines[1]).toMatch(/^• X1 · terminal não informado · excedido há 1 dia\(s\) · próximo dia R\$\s150$/);
    expect(lines[2]).toContain('X3 · Terminal T1 · último dia de free time');
    expect(lines[3]).toContain('X2 · Terminal T1 · 2 dia(s) de free time');
  });
});
