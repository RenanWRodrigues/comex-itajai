/**
 * Time rules (CLAUDE.md rule 4): every "day" is a calendar day in America/Sao_Paulo.
 * Instants carry an offset; local dates ("yyyy-MM-dd") are calendar dates and are never shifted.
 */
import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz';
import type { Instant, LocalDate } from './types';

export const TIME_ZONE = 'America/Sao_Paulo';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;

export const isLocalDate = (v: string): boolean => DATE_ONLY.test(v);

function toMs(ts: Instant | Date): number {
  const ms = typeof ts === 'string' ? Date.parse(ts) : ts.getTime();
  if (Number.isNaN(ms)) throw new RangeError(`Data inválida: ${String(ts)}`);
  return ms;
}

/** "yyyy-MM-dd" in São Paulo. A local date passes through unchanged. */
export function localDate(ts: Instant | LocalDate | Date): LocalDate {
  if (typeof ts === 'string' && isLocalDate(ts)) return ts;
  return formatInTimeZone(toMs(ts), TIME_ZONE, 'yyyy-MM-dd');
}

/** Day number of a local date (days since 1970-01-01), for exact calendar arithmetic. */
function dayNumber(d: LocalDate): number {
  const m = DATE_ONLY.exec(d);
  if (!m) throw new RangeError(`Data local inválida: ${d}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY;
}

function fromDayNumber(n: number): LocalDate {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Calendar days from a to b, counted on São Paulo local dates (b − a; negative if b is earlier). */
export function daysBetweenLocal(a: Instant | LocalDate, b: Instant | LocalDate): number {
  return dayNumber(localDate(b)) - dayNumber(localDate(a));
}

/** Elapsed hours from a to b (exact, independent of time zone). */
export function hoursBetween(a: Instant, b: Instant): number {
  return (toMs(b) - toMs(a)) / MS_PER_HOUR;
}

/** Elapsed days from a to b as a fraction (54 h → 2.25), used by every lead-time KPI. */
export function elapsedDays(a: Instant, b: Instant): number {
  return hoursBetween(a, b) / 24;
}

/** Wall-clock Date in São Paulo (for display/bucketing only; never for arithmetic between instants). */
export function toTz(ts: Instant | Date): Date {
  return toZonedTime(toMs(ts), TIME_ZONE);
}

/** True when the local date of `date` falls in [from, to] (inclusive). Missing date → false. */
export function inPeriod(date: Instant | LocalDate | null | undefined, from: LocalDate, to: LocalDate): boolean {
  if (date == null) return false;
  const d = localDate(date);
  return d >= from && d <= to;
}

export function addDaysLocal(d: LocalDate, days: number): LocalDate {
  return fromDayNumber(dayNumber(d) + days);
}

/** Same calendar day `years` later/earlier; 29/02 falls back to 28/02 in non-leap years. */
export function shiftYears(d: LocalDate, years: number): LocalDate {
  const m = DATE_ONLY.exec(d);
  if (!m) throw new RangeError(`Data local inválida: ${d}`);
  const y = Number(m[1]) + years;
  const month = Number(m[2]);
  const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
  const day = Math.min(Number(m[3]), lastDay);
  return `${String(y).padStart(4, '0')}-${m[2]}-${String(day).padStart(2, '0')}`;
}

/**
 * First instant of the local day in São Paulo. Used to turn a local period into a timestamp range.
 * On the old DST start days midnight did not exist (clocks jumped 00:00 → 01:00): the day then starts at 01:00.
 */
export function startOfLocalDay(d: LocalDate): Date {
  if (!isLocalDate(d)) throw new RangeError(`Data local inválida: ${d}`);
  let t = fromZonedTime(`${d}T00:00:00`, TIME_ZONE).getTime();
  while (localDate(new Date(t)) < d) t += MS_PER_HOUR;
  return new Date(t);
}

/** Local date of "now" (or of the given instant). */
export function todayLocal(now: Instant | Date = new Date()): LocalDate {
  return localDate(now);
}
