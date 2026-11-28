/**
 * Views of the /brasil page over Comex Stat rows of ONE scope (docs/KPIS.md), pure. Each number reuses the KPI
 * functions (fob, fob_yoy, price_per_kg, volume_price_split): the page never has its own formula.
 */
import { compute as fob } from './kpis/fob';
import { compute as fobYoy } from './kpis/fob_yoy';
import { compute as pricePerKg } from './kpis/price_per_kg';
import { comexInPeriod, sum } from './kpis/shared';
import { compute as split } from './kpis/volume_price_split';
import { ratio } from './stats';
import { shiftYears } from './time';
import type { ComexRow, LocalDate } from './types';

export type Period = { from: LocalDate; to: LocalDate };

/** Year-over-year trend class used for colour (cyan grew, violet stable, pink fell): ±5% is "stable". */
export const STABLE_BAND = 0.05;
export type Trend = 'up' | 'flat' | 'down' | 'new';
export function trendOf(yoy: number | null, previous: number): Trend {
  if (yoy === null) return previous > 0 ? 'down' : 'new';
  if (yoy > STABLE_BAND) return 'up';
  if (yoy < -STABLE_BAND) return 'down';
  return 'flat';
}

/** SH2 chapter of an SH4 heading ("8471" → "84"). */
export const sh2Of = (sh4: string | null | undefined): string | null => (sh4 && /^\d{4}$/.test(sh4) ? sh4.slice(0, 2) : null);

function groupBy(rows: readonly ComexRow[], key: (r: ComexRow) => string | null): Map<string, ComexRow[]> {
  const m = new Map<string, ComexRow[]>();
  for (const r of rows) {
    const k = key(r);
    if (k === null) continue;
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}

export type Partner = {
  iso3: string;
  fob_usd: number;
  previous_usd: number;
  /** fob_yoy of the country; null without previous-year trade. */
  yoy: number | null;
  share: number | null;
  kg: number;
  price_per_kg: number | null;
  trend: Trend;
};

/** Countries of the period by FOB (largest first), with the same period one year earlier. Rows without country are left out. */
export function partners(rows: readonly ComexRow[], p: Period): Partner[] {
  const total = sum(comexInPeriod(rows, p.from, p.to), (r) => r.fob_usd);
  const out: Partner[] = [];
  for (const [iso3, list] of groupBy(rows, (r) => r.country_iso3 ?? null)) {
    const f = fob(list, p);
    const y = fobYoy(list, p);
    const previous = y.detail?.previous ?? 0;
    if (!f.value && !previous) continue;
    const current = f.value ?? 0;
    out.push({
      iso3,
      fob_usd: current,
      previous_usd: previous,
      yoy: y.value,
      share: ratio(current, total),
      kg: f.detail?.kg ?? 0,
      price_per_kg: pricePerKg(list, p).value,
      trend: trendOf(y.value, previous),
    });
  }
  return out.sort((a, b) => b.fob_usd - a.fob_usd || a.iso3.localeCompare(b.iso3));
}

/** Months of the period in order ("2026-01"…"2026-10"). */
export function periodMonths(p: Period): string[] {
  const out: string[] = [];
  let y = Number(p.from.slice(0, 4));
  let m = Number(p.from.slice(5, 7));
  const end = p.to.slice(0, 7);
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    if (ym > end) break;
    out.push(ym);
    m = m === 12 ? 1 : m + 1;
    if (m === 1) y++;
  }
  return out;
}

export type MonthPoint = { ym: string; fob_usd: number | null; previous_usd: number | null };

/** FOB of each month of the period and of the same month one year earlier (null = no rows that month). */
export function monthlyWithPrevious(rows: readonly ComexRow[], p: Period): MonthPoint[] {
  const byMonth = groupBy(rows, (r) => r.ym);
  const prevYm = (ym: string) => shiftYears(`${ym}-01`, -1).slice(0, 7);
  return periodMonths(p).map((ym) => {
    const cur = byMonth.get(ym);
    const prev = byMonth.get(prevYm(ym));
    return { ym, fob_usd: cur ? sum(cur, (r) => r.fob_usd) : null, previous_usd: prev ? sum(prev, (r) => r.fob_usd) : null };
  });
}

/** Grid for the 3D surface: `grid[j][i]` = FOB (US$) of country j in month i (0 when the country did not trade). */
export function monthCountryGrid(rows: readonly ComexRow[], months: readonly string[], countries: readonly string[]): number[][] {
  const cell = new Map<string, number>();
  for (const r of rows) {
    if (!r.country_iso3) continue;
    const k = `${r.country_iso3}|${r.ym}`;
    cell.set(k, (cell.get(k) ?? 0) + r.fob_usd);
  }
  return countries.map((c) => months.map((ym) => cell.get(`${c}|${ym}`) ?? 0));
}

export type SplitRow = { key: string; total: number; volume: number; price: number; fob_usd: number; previous_usd: number };

/**
 * Price × volume decomposition (volume_price_split) of the `limit` largest groups of the period — SH4 headings when
 * the scope has them, countries otherwise. Groups without kg in either year have no split and are skipped.
 * For every row, volume + price = total (exact).
 */
export function splitBy(rows: readonly ComexRow[], key: 'sh4' | 'country_iso3', p: Period, limit = 10): SplitRow[] {
  const out: SplitRow[] = [];
  for (const [k, list] of groupBy(rows, (r) => r[key] ?? null)) {
    const s = split(list, p);
    if (s.value === null || !s.detail) continue;
    out.push({ key: k, total: s.value, volume: s.detail.volume, price: s.detail.price, fob_usd: s.detail.fob1, previous_usd: s.detail.fob0 });
  }
  return out.sort((a, b) => b.fob_usd - a.fob_usd || a.key.localeCompare(b.key)).slice(0, limit);
}
