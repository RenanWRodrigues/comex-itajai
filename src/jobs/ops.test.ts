import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@/db/testing';
import { ingestion_runs } from '@/db/schema';
import { createLogger } from '@/lib/log';
import type { AlertMessage, Notifier } from './notify';
import { runOpsAlerts } from './ops';

const log = createLogger({ level: 'silent' });
const NOW = new Date('2026-11-30T14:15:00-03:00');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000);

function teams(fail = false): Notifier & { sent: AlertMessage[] } {
  const sent: AlertMessage[] = [];
  return {
    channel: 'teams',
    sent,
    send: async (m) => {
      if (fail) throw new Error('Teams respondeu HTTP 500.');
      sent.push(m);
    },
  };
}

describe('runOpsAlerts', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createTestDb();
    // bcb: 2nd failure in a row 10 min ago → alert. comexstat: ok 2 days ago (within its 40-day SLA).
    await db.insert(ingestion_runs).values([
      { source: 'bcb', started_at: ago(200), finished_at: ago(199), status: 'ok' },
      { source: 'bcb', started_at: ago(80), finished_at: ago(79), status: 'error', error: 'HTTP 502' },
      { source: 'bcb', started_at: ago(11), finished_at: ago(10), status: 'error', error: 'HTTP 503' },
      { source: 'comexstat', started_at: ago(2 * 24 * 60), finished_at: ago(2 * 24 * 60 - 5), status: 'ok' },
    ]);
  });
  afterEach(() => db.$client.close());

  it('envia ao Teams só o incidente novo (e-mail de free time não recebe)', async () => {
    const t = teams();
    const email: Notifier & { sent: AlertMessage[] } = { ...teams(), channel: 'email' };
    const r = await runOpsAlerts(db, { now: NOW, notifiers: [t, email], log, env: {} });
    expect(r.alerts.map((a) => [a.kind, a.source])).toEqual([['failures', 'bcb']]);
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]!.text).toMatch(/HTTP 503/);
    expect(email.sent).toEqual([]);
    expect(r).toMatchObject({ sent: 1, failed: 0 });
  });

  it('PTAX passou do prazo de 1 dia útil: avisa na hora em que venceu', async () => {
    // Last bcb success 199 min before NOW is fine; move NOW to just after its deadline (1 business day + 2 h).
    const deadline = new Date(ago(199).getTime() + 24 * 3_600_000 + 2 * 3_600_000);
    const r = await runOpsAlerts(db, { now: new Date(deadline.getTime() + 5 * 60_000), notifiers: [teams()], log, env: {} });
    expect(r.alerts.map((a) => [a.kind, a.source])).toContainEqual(['sla', 'bcb']);
  });

  it('falha de envio é contada e não derruba o job', async () => {
    const r = await runOpsAlerts(db, { now: NOW, notifiers: [teams(true)], log, env: {} });
    expect(r).toMatchObject({ sent: 0, failed: 1 });
  });

  it('sem canal configurado: só registra no log', async () => {
    const r = await runOpsAlerts(db, { now: NOW, log, env: {} });
    expect(r.alerts).toHaveLength(1);
    expect(r).toMatchObject({ sent: 0, failed: 0 });
  });
});
