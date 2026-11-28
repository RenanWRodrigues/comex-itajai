/**
 * Freshness of each source (prompt 12): is the last SUCCESSFUL ingestion within the source's SLA?
 * - BCB: 1 business day (Sat/Sun skipped; national holidays are not modelled) + 2 h of slack for the scheduler;
 * - Comex Stat 40 days, ANTAQ 120 days, CSV uploads 7 days;
 * - Siscomex: 2 h counted only inside business hours (08:00–19:00 Brasília, Mon–Fri) — outside them it is never late.
 * Pure `freshness()`; `freshnessAll()` reads ingestion_runs.
 */
import { and, eq, max } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { ingestion_runs } from '@/db/schema';
import { fmtDate } from '@/domain/format';
import { toTz } from '@/domain/time';
import type { Instant } from '@/domain/types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type FreshSource = 'bcb' | 'comexstat' | 'antaq' | 'siscomex' | 'csv';
type Sla = { kind: 'business_days'; days: number; graceHours: number } | { kind: 'days'; days: number } | { kind: 'business_hours'; hours: number };

export const SLA: Record<FreshSource, Sla & { label: string }> = {
  bcb: { kind: 'business_days', days: 1, graceHours: 2, label: '1 dia útil' },
  comexstat: { kind: 'days', days: 40, label: '40 dias' },
  antaq: { kind: 'days', days: 120, label: '120 dias' },
  siscomex: { kind: 'business_hours', hours: 2, label: '2 h em horário comercial' },
  csv: { kind: 'days', days: 7, label: '7 dias' },
};

/** Sources whose freshness is checked: the ones that can actually run here (ANTAQ waits for prompt 08). */
export function defaultFreshSources(env: Record<string, string | undefined> = process.env): FreshSource[] {
  return ['bcb', 'comexstat', 'csv', ...(env.SISCOMEX_ENABLED === 'true' ? (['siscomex'] as const) : [])];
}

export const SOURCE_NAME: Record<FreshSource, string> = {
  bcb: 'Banco Central (PTAX)',
  comexstat: 'Comex Stat',
  antaq: 'ANTAQ',
  siscomex: 'Portal Único Siscomex',
  csv: 'Importação de CSV',
};

export type Freshness = {
  source: FreshSource;
  status: 'ok' | 'late' | 'never';
  lastSuccess: Instant | null;
  /** When it becomes (or became) late; null when not applicable. */
  deadline: Instant | null;
  message: string;
};

const weekday = (ms: number) => toTz(new Date(ms)).getDay(); // 0 = Sunday, in São Paulo
const isWeekend = (ms: number) => weekday(ms) === 0 || weekday(ms) === 6;

/** `ms` moved forward by n business days (same time of day; Saturdays and Sundays skipped). */
function addBusinessDays(ms: number, n: number): number {
  let t = ms;
  for (let left = n; left > 0; ) {
    t += DAY;
    if (!isWeekend(t)) left--;
  }
  return t;
}

/** Start (08:00) and end (19:00) of the business window of the local day of `ms`, or null on weekends. */
function businessWindow(ms: number): { start: number; end: number } | null {
  if (isWeekend(ms)) return null;
  const local = toTz(new Date(ms));
  const sinceMidnight = (local.getHours() * 60 + local.getMinutes()) * 60_000 + local.getSeconds() * 1000 + local.getMilliseconds();
  const midnight = ms - sinceMidnight;
  return { start: midnight + 8 * HOUR, end: midnight + 19 * HOUR };
}

export function freshness(source: FreshSource, at: { lastSuccess: Instant | null; now: Instant }): Freshness {
  const sla = SLA[source];
  const name = SOURCE_NAME[source];
  const now = Date.parse(at.now);
  if (!at.lastSuccess) {
    return { source, status: 'never', lastSuccess: null, deadline: null, message: `${name}: nenhuma ingestão concluída com sucesso.` };
  }
  const last = Date.parse(at.lastSuccess);
  let deadline: number | null;
  if (sla.kind === 'business_days') deadline = addBusinessDays(last, sla.days) + sla.graceHours * HOUR;
  else if (sla.kind === 'days') deadline = last + sla.days * DAY;
  else {
    const w = businessWindow(now);
    deadline = w && now >= w.start && now <= w.end ? Math.max(last, w.start) + sla.hours * HOUR : null;
  }
  const late = deadline !== null && now > deadline;
  const when = `${fmtDate(new Date(last).toISOString())} ${toTz(new Date(last)).toTimeString().slice(0, 5)}`;
  return {
    source,
    status: late ? 'late' : 'ok',
    lastSuccess: new Date(last).toISOString(),
    deadline: deadline === null ? null : new Date(deadline).toISOString(),
    message: late ? `${name}: última ingestão com sucesso em ${when}, além do prazo de ${sla.label}.` : `${name}: em dia (última em ${when}).`,
  };
}

/** Freshness of the given sources from ingestion_runs (last run with status ok). */
export async function freshnessAll(db: Db, now: Instant, sources: readonly FreshSource[]): Promise<Freshness[]> {
  const rows = await db
    .select({ source: ingestion_runs.source, last: max(ingestion_runs.finished_at) })
    .from(ingestion_runs)
    .where(and(eq(ingestion_runs.status, 'ok')))
    .groupBy(ingestion_runs.source);
  const last = new Map(rows.map((r) => [r.source, r.last]));
  return sources.map((s) => {
    const l = last.get(s);
    return freshness(s, { lastSuccess: l ? new Date(l).toISOString() : null, now });
  });
}
