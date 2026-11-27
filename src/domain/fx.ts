/**
 * Conversion to reais by the BCB PTAX selling rate (CLAUDE.md rule 5): the rate of the day or, on weekends and
 * holidays, of the last earlier business day with a quote. Money stays in integer cents.
 */
import { daysBetweenLocal, localDate } from './time';
import type { Currency, Instant, LocalDate } from './types';

export type Rate = { date: LocalDate; sell: number; currency?: Currency };

/** Older than this the rate is considered missing (a gap of a week means the series is incomplete, not a holiday). */
export const MAX_RATE_AGE_DAYS = 7;

/** PTAX selling rate valid on `date` for `currency` (rates without currency count as USD), or null. */
export function rateOn(date: LocalDate | Instant, rates: readonly Rate[], currency: Currency = 'USD'): Rate | null {
  const day = localDate(date);
  let best: Rate | null = null;
  for (const r of rates) {
    if ((r.currency ?? 'USD') !== currency || r.date > day) continue;
    if (!best || r.date > best.date) best = r;
  }
  if (!best || daysBetweenLocal(best.date, day) > MAX_RATE_AGE_DAYS) return null;
  return best;
}

/** Amount in cents of `currency` → BRL cents (rounded half away from zero). Null when there is no valid rate. */
export function toBrl(amountCents: number, currency: Currency, date: LocalDate | Instant, rates: readonly Rate[]): number | null {
  if (currency === 'BRL') return amountCents;
  const r = rateOn(date, rates, currency);
  if (!r) return null;
  const v = amountCents * r.sell;
  return Math.sign(v) * Math.round(Math.abs(v));
}
