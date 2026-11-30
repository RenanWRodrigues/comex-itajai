/**
 * `pnpm job:ops` (hourly, .github/workflows/ingest.yml): operations alerts to the Teams channel — 2 consecutive
 * ingestion failures or a source past its SLA (rules in domain/opsAlerts.ts). Only the Teams notifier is used: the
 * e-mail channel (ALERT_EMAIL_TO) is for the free-time alerts of the operation team, not for platform incidents.
 * Without TEAMS_WEBHOOK_URL the alerts are only logged.
 */
import { desc, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { ingestion_runs } from '@/db/schema';
import { opsAlerts, type OpsAlert, type RunLite } from '@/domain/opsAlerts';
import { createLogger, type Logger } from '@/lib/log';
import { defaultFreshSources, freshnessAll } from './freshness';
import { createNotifiers, type Notifier } from './notify';
import { SOURCE_IDS } from './types';

export type OpsOpts = { now?: Date; env?: Record<string, string | undefined>; notifiers?: Notifier[]; log?: Logger; windowMs?: number };
export type OpsReport = { alerts: OpsAlert[]; sent: number; failed: number };

export async function runOpsAlerts(db: Db, opts: OpsOpts = {}): Promise<OpsReport> {
  const now = (opts.now ?? new Date()).toISOString();
  const env = opts.env ?? process.env;
  const log = (opts.log ?? createLogger()).child({ component: 'ops' });

  const runs: Record<string, RunLite[]> = {};
  for (const source of SOURCE_IDS) {
    runs[source] = (await db
      .select({ status: ingestion_runs.status, finished_at: ingestion_runs.finished_at, error: ingestion_runs.error })
      .from(ingestion_runs)
      .where(eq(ingestion_runs.source, source))
      .orderBy(desc(ingestion_runs.started_at))
      .limit(4)).map((r) => ({ status: r.status, finished_at: r.finished_at ? new Date(r.finished_at).toISOString() : null, error: r.error }));
  }
  const freshness = await freshnessAll(db, now, defaultFreshSources(env));
  const alerts = opsAlerts({ now, runs, freshness, ...(opts.windowMs ? { windowMs: opts.windowMs } : {}) });

  const teams = (opts.notifiers ?? createNotifiers(env, log)).filter((n) => n.channel === 'teams');
  let sent = 0;
  let failed = 0;
  for (const a of alerts) {
    log.warn('ops.alert', { kind: a.kind, source: a.source });
    for (const n of teams) {
      try {
        await n.send({ subject: a.subject, text: a.text });
        sent++;
      } catch (e) {
        failed++;
        log.error('ops.send_failed', { channel: n.channel, error: (e as Error).message });
      }
    }
  }
  if (alerts.length && !teams.length) log.warn('ops.no_channel', { alerts: alerts.length });
  return { alerts, sent, failed };
}
