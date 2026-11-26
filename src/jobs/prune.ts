/**
 * Data retention (docs/SECURITY.md, LGPD): deletes the company's operational data whose last activity is older
 * than DATA_RETENTION_MONTHS. Deleting a shipment cascades to its containers, declarations, events, invoices and
 * alerts. Public statistics (Comex Stat, ANTAQ, PTAX) hold no personal data and are kept.
 * `dryRun` only counts.
 */
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { startOfLocalDay } from '@/domain/time';
import type { LocalDate } from '@/domain/types';
import type { Db } from '@/db/client';

export const DEFAULT_RETENTION_MONTHS = 60;

export function retentionMonths(env: Record<string, string | undefined> = process.env): number {
  const raw = env.DATA_RETENTION_MONTHS;
  if (raw === undefined || raw.trim() === '') return DEFAULT_RETENTION_MONTHS;
  const r = z.coerce.number().int().min(1).max(240).safeParse(raw);
  if (!r.success) throw new Error('DATA_RETENTION_MONTHS deve ser um número inteiro de meses entre 1 e 240.');
  return r.data;
}

/** Same day `months` earlier (31/05 − 3 months → 28/02 or 29/02). */
export function retentionCutoff(today: LocalDate, months: number): LocalDate {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) - months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export type PruneResult = {
  cutoff: LocalDate;
  dryRun: boolean;
  shipments: number;
  orphan_containers: number;
  orphan_declarations: number;
  ingestion_runs: number;
};

const count = (r: unknown) => {
  const rows = Array.isArray(r) ? r : (r as { rows: unknown[] }).rows;
  return Number((rows[0] as { n: number | string }).n);
};

export async function prune(db: Db, opts: { today: LocalDate; months: number; dryRun?: boolean }): Promise<PruneResult> {
  const cutoff = retentionCutoff(opts.today, opts.months);
  const before = startOfLocalDay(cutoff).toISOString();
  const dryRun = !!opts.dryRun;

  // Last activity of each record: the latest of its timestamps (greatest ignores nulls).
  const oldShipments = sql`coalesce(greatest(etd, atd, ata, delivered_at, promised_date::timestamptz), created_at) < ${before}`;
  const oldContainers = sql`shipment_id is null and coalesce(greatest(discharged_at, gate_out_at, empty_returned_at), created_at) < ${before}`;
  const oldDeclarations = sql`shipment_id is null and coalesce(greatest(registered_at, channel_at, released_at), created_at) < ${before}`;
  const oldRuns = sql`started_at < ${before}`;

  const run = async (table: string, where: ReturnType<typeof sql>) => {
    const t = sql.raw(table);
    if (dryRun) return count(await db.execute(sql`select count(*)::int as n from ${t} where ${where}`));
    return count(await db.execute(sql`with d as (delete from ${t} where ${where} returning 1) select count(*)::int as n from d`));
  };

  return {
    cutoff,
    dryRun,
    shipments: await run('shipments', oldShipments),
    orphan_containers: await run('containers', oldContainers),
    orphan_declarations: await run('customs_declarations', oldDeclarations),
    ingestion_runs: await run('ingestion_runs', oldRuns), // cascades to data_quality_issues
  };
}
