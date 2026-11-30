/**
 * First load of a staging/production database (prompt 21, `pnpm bootstrap:prod`). Idempotent — every step upserts by
 * natural key, so it can be re-run after a failure:
 * 1. pending migrations, behind the destructive lock (db/migrationGuard.ts);
 * 2. real reference data: ports and routes (never the simulated carriers/terminals nor simulated operations);
 * 3. history of the public sources, each recorded in ingestion_runs (actor "bootstrap"): Comex Stat 36 months,
 *    ANTAQ 2 years (connector postponed — prompt 08, reported as skipped), PTAX 3 years.
 * A failing source does not stop the next one; the summary says which one to re-run.
 */
import type { Db, DbHandle } from '@/db/client';
import { guardedMigrate } from '@/db/migrationGuard';
import { seedPortsAndRoutes } from '@/db/seed';
import { todayLocal } from '@/domain/time';
import type { LocalDate } from '@/domain/types';
import type { Logger } from '@/lib/log';
import { ingestBcb, type IngestBcbOpts } from './bcb';
import { addMonths, ingestComexStat, type IngestComexOpts } from './comexstat';
import { registry as defaultRegistry, type Registry } from './registry';
import { runIngest, type RunSummary } from './runner';
import type { JobResult } from './types';

export const HISTORY = { comexstatMonths: 36, antaqYears: 2, ptaxYears: 3 } as const;

type Ingest = {
  comexstat: (db: Db, o: IngestComexOpts) => Promise<JobResult>;
  bcb: (db: Db, o: IngestBcbOpts) => Promise<JobResult>;
};

/** Same calendar day `n` years earlier (29 Feb → 28 Feb when that year is not a leap year). */
export function yearsBefore(d: LocalDate, n: number): LocalDate {
  const y = Number(d.slice(0, 4)) - n;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const md = d.slice(5);
  return `${y}-${md === '02-29' && !leap ? '02-28' : md}` as LocalDate;
}

export type BootstrapOpts = { now?: Date; log?: Logger; allow?: string; /** Tests replace the network ingestions. */ ingest?: Partial<Ingest> };
export type BootstrapReport = { migrations: string[]; sources: RunSummary[] };

export async function bootstrap(h: DbHandle, opts: BootstrapOpts = {}): Promise<BootstrapReport> {
  const now = opts.now ?? new Date();
  const today: LocalDate = todayLocal(now);
  const ingest: Ingest = { comexstat: ingestComexStat, bcb: ingestBcb, ...opts.ingest };
  const log = opts.log ? { log: opts.log } : {};

  const { applied } = await guardedMigrate(h, { allow: opts.allow ?? '' });
  await seedPortsAndRoutes(h.db);

  const sinceMonth = addMonths(today.slice(0, 7), -(HISTORY.comexstatMonths - 1));
  const sinceDay = yearsBefore(today, HISTORY.ptaxYears);
  const history: Registry = {
    ...defaultRegistry,
    comexstat: { id: 'comexstat', name: defaultRegistry.comexstat.name, available: true, run: (ctx) => ingest.comexstat(ctx.db, { ...log, force: true, since: sinceMonth }) },
    bcb: { id: 'bcb', name: defaultRegistry.bcb.name, available: true, run: (ctx) => ingest.bcb(ctx.db, { ...log, since: sinceDay }) },
  };

  const sources: RunSummary[] = [];
  for (const source of ['comexstat', 'antaq', 'bcb'] as const) {
    sources.push(await runIngest(h.db, source, { registry: history, actor: 'bootstrap', now: () => new Date(), ...log }));
  }
  return { migrations: applied, sources };
}
