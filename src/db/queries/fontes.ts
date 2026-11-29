/**
 * Everything /fontes shows: per source, the last run, the freshness against its SLA (domain/freshness.ts), the latest
 * errors and the open data-quality issues. Error texts were masked when written (jobs/runner, lib/log redact).
 */
import { and, count, desc, eq, isNull, max } from 'drizzle-orm';
import { freshness, SLA, SOURCE_NAME, type Freshness, type FreshSource } from '@/domain/freshness';
import type { Db } from '../client';
import { data_quality_issues as dq, ingestion_runs as runs } from '../schema';

export const FONTES: readonly FreshSource[] = ['comexstat', 'antaq', 'bcb', 'siscomex', 'csv'];
/** Workflow task of each source (".github/workflows/ingest.yml" inputs.task); CSV comes from uploads, not a job. */
export const TASK_OF: Partial<Record<FreshSource, 'comexstat' | 'antaq' | 'bcb' | 'siscomex'>> = { comexstat: 'comexstat', antaq: 'antaq', bcb: 'bcb', siscomex: 'siscomex' };

export type RunView = { status: 'running' | 'ok' | 'error'; started_at: string; finished_at: string | null; rows: number; error: string | null };
export type FonteView = {
  source: FreshSource;
  name: string;
  sla: string;
  freshness: Freshness;
  last_run: RunView | null;
  errors: RunView[];
  issues_open: number;
  issues: { rule: string; message: string; severity: string }[];
  /** Why the source may be quiet on purpose (ANTAQ offline, Siscomex disabled…). */
  note: string | null;
  task: string | null;
};

const view = (r: typeof runs.$inferSelect): RunView => ({
  status: r.status,
  started_at: r.started_at.toISOString(),
  finished_at: r.finished_at?.toISOString() ?? null,
  rows: r.rows,
  error: r.error,
});

function noteOf(s: FreshSource, env: Record<string, string | undefined>): string | null {
  if (s === 'antaq') return 'O download de dados abertos da ANTAQ está fora do ar desde 23/06/2026; o conector espera ele voltar.';
  if (s === 'siscomex' && env.SISCOMEX_ENABLED !== 'true') return 'Desligado: o Portal Único exige certificado digital (SISCOMEX_ENABLED).';
  if (s === 'csv') return 'Alimentada pela importação de CSV (/admin/importar), sem agendamento.';
  return null;
}

export async function fontesData(db: Db, now: Date, env: Record<string, string | undefined> = process.env): Promise<FonteView[]> {
  const nowIso = now.toISOString();
  const [lastOk, openCounts] = await Promise.all([
    db.select({ source: runs.source, last: max(runs.finished_at) }).from(runs).where(eq(runs.status, 'ok')).groupBy(runs.source),
    db.select({ source: dq.source, n: count() }).from(dq).where(isNull(dq.resolved_at)).groupBy(dq.source),
  ]);
  const okBy = new Map(lastOk.map((r) => [r.source, r.last]));
  const openBy = new Map(openCounts.map((r) => [r.source, r.n]));
  return Promise.all(
    FONTES.map(async (s) => {
      const [last, errors, issues] = await Promise.all([
        db.select().from(runs).where(eq(runs.source, s)).orderBy(desc(runs.started_at)).limit(1),
        db.select().from(runs).where(and(eq(runs.source, s), eq(runs.status, 'error'))).orderBy(desc(runs.started_at)).limit(3),
        db.select({ rule: dq.rule, message: dq.message, severity: dq.severity }).from(dq).where(and(eq(dq.source, s), isNull(dq.resolved_at))).orderBy(desc(dq.detected_at)).limit(3),
      ]);
      const lastSuccess = okBy.get(s);
      return {
        source: s,
        name: SOURCE_NAME[s],
        sla: SLA[s].label,
        freshness: freshness(s, { lastSuccess: lastSuccess ? new Date(lastSuccess).toISOString() : null, now: nowIso }),
        last_run: last[0] ? view(last[0]) : null,
        errors: errors.map(view),
        issues_open: openBy.get(s) ?? 0,
        issues,
        note: noteOf(s, env),
        task: TASK_OF[s] ?? null,
      };
    }),
  );
}
