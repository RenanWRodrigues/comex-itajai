/**
 * Typed filters shared by the repositories (prompt 13 validates them from the URL with Zod).
 * Periods are local dates in São Paulo; the database compares instants, so a period becomes
 * [start of `from`, start of the day after `to`).
 */
import { addDaysLocal, startOfLocalDay } from '@/domain/time';
import type { Flow, LocalDate } from '@/domain/types';
import { sql, type SQL } from 'drizzle-orm';

export type Filters = {
  flow?: Flow;
  from?: LocalDate;
  to?: LocalDate;
  carrier?: string;
  terminal?: string;
  /** Port at either end (UN/LOCODE). */
  port?: string;
  /** Foreign port of the route (origin of imports, destination of exports). */
  route?: string;
};

export type Range = { start: Date; end: Date };

/** Instant range of a local period; open ends become ±infinity-like bounds. */
export function periodRange(f: Pick<Filters, 'from' | 'to'>): Range | null {
  if (!f.from && !f.to) return null;
  return {
    start: f.from ? startOfLocalDay(f.from) : new Date('1900-01-01T00:00:00Z'),
    end: f.to ? startOfLocalDay(addDaysLocal(f.to, 1)) : new Date('9999-01-01T00:00:00Z'),
  };
}

/** `col` falls in the range (start inclusive, end exclusive). */
export function inRange(col: SQL | unknown, r: Range): SQL {
  return sql`(${col} >= ${r.start.toISOString()} and ${col} < ${r.end.toISOString()})`;
}

/** ISO string of a timestamptz read as Date (null stays null). */
export function iso(d: Date | string | null | undefined): string | null {
  if (d == null) return null;
  return (typeof d === 'string' ? new Date(d) : d).toISOString();
}

/** Date from an ISO instant (null stays null), for writing. */
export function toDate(s: string | null | undefined): Date | null {
  return s == null ? null : new Date(s);
}

export function chunks<T>(rows: readonly T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}
