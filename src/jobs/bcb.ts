/**
 * PTAX ingestion into fx_rates (prompt 09; docs/DATA_SOURCES.md §3). Per currency: from the last stored date − 5 days
 * (the BCB may correct recent quotes) — or January 1st of the previous year on the first run — to today, in
 * one-year windows. Upsert by (date, currency): running twice changes nothing. A latest quote older than 7 days is
 * reported (the series stopped, not a holiday).
 */
import type { Db } from '@/db/client';
import { fxRepo } from '@/db/repos/fx';
import { createBcb, type BcbApi } from '@/connectors/bcb/client';
import { MAX_RATE_AGE_DAYS } from '@/domain/fx';
import { addDaysLocal, daysBetweenLocal, todayLocal } from '@/domain/time';
import type { Currency, LocalDate } from '@/domain/types';
import { createLogger, type Logger } from '@/lib/log';
import type { JobResult, QualityIssue } from './types';

export const CURRENCIES = ['USD', 'EUR'] as const satisfies readonly Exclude<Currency, 'BRL'>[];
export const REVISION_DAYS = 5;

export type IngestBcbOpts = {
  now?: LocalDate | Date;
  api?: BcbApi;
  log?: Logger;
  currencies?: readonly (typeof CURRENCIES)[number][];
  /** First day of a history load (`pnpm bootstrap:prod`): moves the start earlier, never later. */
  since?: LocalDate;
};

/** [from, to] in calendar-year windows. */
export function yearWindows(from: LocalDate, to: LocalDate): [LocalDate, LocalDate][] {
  const out: [LocalDate, LocalDate][] = [];
  let start = from;
  while (start <= to) {
    const yearEnd = `${start.slice(0, 4)}-12-31`;
    const end = yearEnd < to ? yearEnd : to;
    out.push([start, end]);
    start = addDaysLocal(end, 1);
  }
  return out;
}

export async function ingestBcb(db: Db, opts: IngestBcbOpts = {}): Promise<JobResult> {
  const api = opts.api ?? createBcb(opts.log ? { log: opts.log } : {});
  const log = (opts.log ?? createLogger()).child({ component: 'bcb' });
  const repo = fxRepo(db);
  const today = typeof opts.now === 'string' ? opts.now : todayLocal(opts.now ?? new Date());
  const issues: QualityIssue[] = [];
  let rows = 0;

  for (const currency of opts.currencies ?? CURRENCIES) {
    const last = await repo.lastDate(currency);
    const base = last ? addDaysLocal(last, -REVISION_DAYS) : `${Number(today.slice(0, 4)) - 1}-01-01`;
    const from = opts.since && opts.since < base ? opts.since : base;
    for (const [a, b] of yearWindows(from, today)) {
      const rates = await api.ptax(currency, a, b);
      const n = await repo.upsert(rates);
      rows += n;
      log.info('bcb.ptax', { currency, from: a, to: b, rows: n });
    }
    const latest = await repo.lastDate(currency);
    if (!latest || daysBetweenLocal(latest, today) > MAX_RATE_AGE_DAYS) {
      issues.push({
        entity: 'fx_rates',
        entity_key: currency,
        rule: 'ptax_desatualizada',
        message: latest
          ? `PTAX ${currency}: última cotação em ${latest}, mais de ${MAX_RATE_AGE_DAYS} dias antes de ${today}.`
          : `PTAX ${currency}: nenhuma cotação recebida.`,
      });
    }
  }
  return { rows, issues };
}
