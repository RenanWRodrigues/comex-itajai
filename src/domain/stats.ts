/** Small statistics helpers for the KPIs (pure, full precision; rounding only at presentation). */
import type { KpiResult } from './types';

export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

/**
 * Percentile by linear interpolation between closest ranks (same as Excel PERCENTILE.INC / NumPy default):
 * rank = p·(n − 1) on the sorted values. Empty → null.
 */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const rank = p * (s.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return s[lo]! + (s[hi]! - s[lo]!) * (rank - lo);
}

/** Numerator ÷ denominator, null when the denominator is zero (docs/KPIS.md). */
export function ratio(num: number, den: number): number | null {
  return den === 0 ? null : num / den;
}

/** Duration KPI result: mean, p90 and how many rows entered the mean. */
export function durationResult<D extends Record<string, unknown>>(values: readonly number[], detail?: D): KpiResult<D> {
  return { value: mean(values), p90: percentile(values, 0.9), n: values.length, ...(detail ? { detail } : {}) };
}
