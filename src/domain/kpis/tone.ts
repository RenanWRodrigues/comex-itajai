/**
 * Tone of a KPI value against its target and polarity (docs/KPIS.md, "Tom"):
 * - `good`: on the right side of the target (≥ for "higher is better", ≤ for "lower is better");
 * - `warn`: on the wrong side by at most the band (7 p.p. for percentages, adjustable per KPI with `meta.toneBand`);
 * - `bad`: beyond the band;
 * - `ref`: no target or no value — shown as reference, never coloured as good or bad.
 */
import type { KpiMeta } from '../types';

export type KpiTone = 'good' | 'warn' | 'bad' | 'ref';

/** Float slack so 0.95 − 0.07 compares equal to 0.88. */
const EPS = 1e-9;

export function toneBand(meta: Pick<KpiMeta, 'unit' | 'target' | 'toneBand'>): number | null {
  if (meta.target === null) return null;
  if (meta.toneBand !== undefined) return meta.toneBand;
  return meta.unit === 'pct' || meta.unit === 'ratio' ? 0.07 : Math.abs(meta.target) * 0.1;
}

export function kpiTone(meta: Pick<KpiMeta, 'unit' | 'better' | 'target' | 'toneBand'>, value: number | null): KpiTone {
  const band = toneBand(meta);
  if (value === null || meta.target === null || band === null || !Number.isFinite(value)) return 'ref';
  // Shortfall: how far on the wrong side of the target (≤ 0 = met).
  const shortfall = meta.better === 'higher' ? meta.target - value : value - meta.target;
  if (shortfall <= EPS) return 'good';
  if (shortfall <= band + EPS) return 'warn';
  return 'bad';
}
