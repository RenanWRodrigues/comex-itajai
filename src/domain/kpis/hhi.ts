import type { ComexRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { comexInPeriod } from './shared';

export const meta = {
  id: 'hhi',
  name: 'Concentração (HHI)',
  unit: 'index',
  better: 'lower',
  target: null,
  refDate: 'year_month',
  input: 'comex',
} as const satisfies KpiMeta;

/** Σ (share of each country in %)² over FOB — 0 to 10.000. Rows without country are left out. */
export function compute(rows: readonly ComexRow[], opts: KpiOpts): KpiResult<{ countries: number }> {
  const byCountry = new Map<string, number>();
  for (const r of comexInPeriod(rows, opts.from, opts.to)) {
    if (!r.country_iso3) continue;
    byCountry.set(r.country_iso3, (byCountry.get(r.country_iso3) ?? 0) + r.fob_usd);
  }
  const total = [...byCountry.values()].reduce((a, b) => a + b, 0);
  if (total <= 0) return { value: null, n: byCountry.size, detail: { countries: byCountry.size } };
  let hhi = 0;
  for (const v of byCountry.values()) hhi += ((100 * v) / total) ** 2;
  return { value: hhi, n: byCountry.size, detail: { countries: byCountry.size } };
}
