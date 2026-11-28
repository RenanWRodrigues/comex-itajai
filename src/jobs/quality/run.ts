/**
 * Periodic data-quality check (`pnpm job:quality`, scheduled after the ingestions). Reads the operational data, runs
 * every rule of rules.ts plus source freshness, syncs data_quality_issues and records the run in ingestion_runs
 * (source 'quality'). Messages are masked before they are stored.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { invoicesRepo } from '@/db/repos/invoices';
import { qualityRepo, type SyncResult } from '@/db/repos/quality';
import { shipmentsRepo } from '@/db/repos/shipments';
import { containers as containersTable, ingestion_runs } from '@/db/schema';
import { redactString } from '@/lib/log';
import type { ContainerRow, Instant } from '@/domain/types';
import { freshnessAll, type FreshSource } from '../freshness';
import {
  checkDuplicates,
  checkInvoiceVsCalculated,
  checkNegatives,
  checkOrphanContainers,
  checkSourcesLate,
  checkTemporalOrder,
  type RuleIssue,
} from './rules';

export type QualityOpts = { now?: Instant; sources?: readonly FreshSource[] };
export type QualityReport = SyncResult & { runId: string; issues: RuleIssue[] };

/** Sources whose freshness is checked: the ones that can actually run here. */
export function defaultFreshSources(env: Record<string, string | undefined> = process.env): FreshSource[] {
  return ['bcb', 'comexstat', 'csv', ...(env.SISCOMEX_ENABLED === 'true' ? (['siscomex'] as const) : [])];
}

export async function runQuality(db: Db, opts: QualityOpts = {}): Promise<QualityReport> {
  const now = opts.now ?? new Date().toISOString();
  const [run] = await db.insert(ingestion_runs).values({ source: 'quality', actor: 'cron', started_at: new Date(now) }).returning({ id: ingestion_runs.id });
  try {
    const [shipments, invoices, allContainers, fresh] = await Promise.all([
      shipmentsRepo(db).list({}),
      invoicesRepo(db).list(),
      db.select().from(containersTable),
      freshnessAll(db, now, opts.sources ?? defaultFreshSources()),
    ]);
    // Every container (also those without a shipment), as domain rows.
    const containers = allContainers.map((c) => ({
      container_no: c.container_no,
      shipment_id: c.shipment_id,
      discharged_at: c.discharged_at?.toISOString() ?? null,
      gate_out_at: c.gate_out_at?.toISOString() ?? null,
      empty_returned_at: c.empty_returned_at?.toISOString() ?? null,
      free_days_demurrage: c.free_days_demurrage,
      free_days_detention: c.free_days_detention,
      free_mode: c.free_mode,
      tariff_tiers: c.tariff_tiers,
      currency: c.currency,
    }));
    const byNo = new Map<string, ContainerRow>(containers.map((c) => [c.container_no, c]));
    const issues: RuleIssue[] = [
      ...checkTemporalOrder([...shipments, ...containers]),
      ...checkOrphanContainers(containers),
      ...checkDuplicates({ shipments, invoices }),
      ...checkInvoiceVsCalculated(invoices, byNo, now),
      ...checkNegatives({ shipments, containers, invoices }),
      ...checkSourcesLate(fresh),
    ].map((i) => ({ ...i, message: redactString(i.message), ref: redactString(i.ref) }));
    const sync = await qualityRepo(db).sync(issues, run!.id, new Date(now));
    await db.update(ingestion_runs).set({ status: 'ok', finished_at: new Date(), rows: issues.length }).where(eq(ingestion_runs.id, run!.id));
    return { ...sync, runId: run!.id, issues };
  } catch (e) {
    await db.update(ingestion_runs).set({ status: 'error', finished_at: new Date(), error: redactString((e as Error).message).slice(0, 500) }).where(eq(ingestion_runs.id, run!.id));
    throw e;
  }
}
