/** Building blocks shared by the KPI files (pure). */
import { computeContainerDD, type ContainerDD, type DDSegment } from '../demurrage';
import { durationResult } from '../stats';
import { elapsedDays, inPeriod } from '../time';
import type { ComexRow, ContainerRow, Instant, KpiOpts, KpiResult, LocalDate } from '../types';

type Ts = Instant | null | undefined;

export type DurationDetail = {
  /** Rows whose end falls in the period but miss the start timestamp (counted as data-quality issues). */
  missing: number;
  /** End before start: excluded from the mean (bad data). */
  invalid: number;
};

/**
 * Mean / p90 of `end − start` in fractional days over the rows whose END falls in the period
 * (docs/KPIS.md: the reference date of a lead time is the end of the interval). A missing timestamp is excluded,
 * never turned into zero. `adjust` maps the duration (e.g. minus the contract transit); null excludes the row.
 */
export function durationKpi<R>(
  rows: readonly R[],
  start: (r: R) => Ts,
  end: (r: R) => Ts,
  opts: KpiOpts,
  adjust?: (days: number, r: R) => number | null,
): KpiResult<DurationDetail> {
  const values: number[] = [];
  let missing = 0;
  let invalid = 0;
  for (const r of rows) {
    const b = end(r);
    if (!b || !inPeriod(b, opts.from, opts.to)) continue;
    const a = start(r);
    if (!a) {
      missing++;
      continue;
    }
    const days = elapsedDays(a, b);
    if (days < 0) {
      invalid++;
      continue;
    }
    const v = adjust ? adjust(days, r) : days;
    if (v === null) missing++;
    else values.push(v);
  }
  return durationResult(values, { missing, invalid });
}

/** D&D of each container, with `today`/`threshold` from the options. */
export function ddOf(rows: readonly ContainerRow[], opts: KpiOpts): { row: ContainerRow; dd: ContainerDD }[] {
  return rows.map((row) => ({
    row,
    dd: computeContainerDD(row, {
      ...(opts.today !== undefined ? { today: opts.today } : {}),
      ...(opts.threshold !== undefined ? { threshold: opts.threshold } : {}),
    }),
  }));
}

/** Charged segments whose (actual or provisional) end falls in the period. */
export function billedInPeriod(dd: ContainerDD, opts: KpiOpts): DDSegment[] {
  return dd.billed.filter((s) => s.started && inPeriod(s.end, opts.from, opts.to));
}

/** A Comex Stat month belongs to the period when its first day does ("2026-11" ↔ 2026-11-01). */
export function monthInPeriod(ym: string, from: LocalDate, to: LocalDate): boolean {
  return inPeriod(`${ym}-01`, from, to);
}

export function comexInPeriod(rows: readonly ComexRow[], from: LocalDate, to: LocalDate): ComexRow[] {
  return rows.filter((r) => monthInPeriod(r.year_month, from, to));
}

export function sum<R>(rows: readonly R[], f: (r: R) => number): number {
  let s = 0;
  for (const r of rows) s += f(r);
  return s;
}
