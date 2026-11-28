/**
 * Runs the ingestion of a source and records it in ingestion_runs (start, end, rows, status, masked error) plus
 * the data-quality issues the job reports. A source never runs twice at the same time: a run still marked
 * `running` and younger than `staleAfterMs` makes the new one skip; an older one is closed as interrupted.
 */
import { and, eq, lt, gte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { data_quality_issues, ingestion_runs } from '@/db/schema';
import { createLogger, redactString, type Logger } from '@/lib/log';
import { registry as defaultRegistry, SOURCE_IDS, type Registry, type SourceId } from './registry';

export type RunStatus = 'ok' | 'error' | 'skipped';
export type RunSummary = {
  source: SourceId;
  status: RunStatus;
  rows: number;
  issues: number;
  runId?: string;
  /** Masked error, or why it was skipped (pt-BR). */
  message?: string;
};

export type RunOpts = {
  registry?: Registry;
  log?: Logger;
  now?: () => Date;
  /** "cron", or the user's e-mail for manual runs. */
  actor?: string;
  staleAfterMs?: number;
  signal?: AbortSignal;
  force?: boolean;
};

export const STALE_AFTER_MS = 2 * 60 * 60 * 1000;
const ERROR_LIMIT = 500;

export async function runIngest(db: Db, source: SourceId, opts: RunOpts = {}): Promise<RunSummary> {
  const reg = opts.registry ?? defaultRegistry;
  const now = opts.now ?? (() => new Date());
  const log = (opts.log ?? createLogger()).child({ component: 'ingest', source });
  const job = reg[source];

  if (!job.available) {
    const message = job.blocked
      ? `A fonte ${job.name} ainda não tem conector: ${job.blocked} (prompt ${job.prompt}).`
      : `A fonte ${job.name} ainda não tem conector (chega no prompt ${job.prompt}).`;
    log.warn('ingest.skipped', { reason: 'pending' });
    return { source, status: 'skipped', rows: 0, issues: 0, message };
  }

  const startedAt = now();
  const staleBefore = new Date(startedAt.getTime() - (opts.staleAfterMs ?? STALE_AFTER_MS));
  const running = await db
    .select({ id: ingestion_runs.id })
    .from(ingestion_runs)
    .where(and(eq(ingestion_runs.source, source), eq(ingestion_runs.status, 'running'), gte(ingestion_runs.started_at, staleBefore)));
  if (running.length) {
    log.warn('ingest.skipped', { reason: 'running' });
    return { source, status: 'skipped', rows: 0, issues: 0, message: `Já existe uma ingestão de ${job.name} em andamento.` };
  }
  await db
    .update(ingestion_runs)
    .set({ status: 'error', finished_at: startedAt, error: 'Execução interrompida (sem fim registrado).' })
    .where(and(eq(ingestion_runs.source, source), eq(ingestion_runs.status, 'running'), lt(ingestion_runs.started_at, staleBefore)));

  const [run] = await db
    .insert(ingestion_runs)
    .values({ source, started_at: startedAt, actor: opts.actor ?? 'cron' })
    .returning({ id: ingestion_runs.id });
  const runId = run!.id;
  log.info('ingest.start', { run_id: runId });

  try {
    const result = await job.run({ db, log, now: startedAt, ...(opts.signal ? { signal: opts.signal } : {}), ...(opts.force ? { force: true } : {}) });
    const issues = result.issues ?? [];
    if (issues.length) {
      await db.insert(data_quality_issues).values(
        issues.map((i) => ({
          run_id: runId,
          source,
          entity: i.entity,
          entity_key: i.entity_key ? redactString(i.entity_key) : null,
          rule: i.rule,
          message: redactString(i.message),
        })),
      );
    }
    await db
      .update(ingestion_runs)
      .set({ status: 'ok', finished_at: now(), rows: result.rows })
      .where(eq(ingestion_runs.id, runId));
    log.info('ingest.ok', { run_id: runId, rows: result.rows, issues: issues.length });
    return { source, status: 'ok', rows: result.rows, issues: issues.length, runId };
  } catch (e) {
    const err = e as Error & { cause?: Error };
    // Drizzle errors quote every bound value: keep the database's reason when there is one, always masked.
    const message = redactString(err.cause?.message ?? err.message ?? String(e)).slice(0, ERROR_LIMIT);
    await db.update(ingestion_runs).set({ status: 'error', finished_at: now(), error: message }).where(eq(ingestion_runs.id, runId));
    log.error('ingest.error', { run_id: runId, error: message });
    return { source, status: 'error', rows: 0, issues: 0, runId, message };
  }
}

/** `--source=all`: every source in order; pending ones are reported as skipped. */
export async function runAll(db: Db, opts: RunOpts = {}): Promise<RunSummary[]> {
  const out: RunSummary[] = [];
  for (const id of SOURCE_IDS) out.push(await runIngest(db, id, opts));
  return out;
}
