/**
 * Everything /brasil shows for one set of filters (numbers; the UI formats). Rows of ONE Comex Stat scope per
 * recorte (docs/KPIS.md), year-to-date up to the chosen month and the same months one year earlier; the share of
 * Itajaí always from `br_urf` with the URF code discovered by the ingestion.
 */
import { compute as fobYoy } from '@/domain/kpis/fob_yoy';
import { compute as fob } from '@/domain/kpis/fob';
import { compute as freightShare } from '@/domain/kpis/freight_share';
import { compute as hhi } from '@/domain/kpis/hhi';
import { compute as pricePerKg } from '@/domain/kpis/price_per_kg';
import { compute as shareItajai } from '@/domain/kpis/share_itajai';
import { RECORTES, type BrasilFilters } from '@/domain/pageFilters';
import { monthCountryGrid, monthlyWithPrevious, partners, periodMonths, sh2Of, splitBy, type MonthPoint, type Partner, type SplitRow } from '@/domain/tradeViews';
import { todayLocal } from '@/domain/time';
import type { ComexRow } from '@/domain/types';
import { appNow } from '@/lib/clock';
import type { Db } from '../client';
import { comexRepo } from '../repos/comex';
import { refCodesRepo } from '../repos/refCodes';

export const TOP_PARTNERS = 15;
export const SURFACE_COUNTRIES = 12;
export const SPLIT_ROWS = 10;

export type BrasilData = {
  filters: BrasilFilters;
  /** Latest month with data in the scope and flow ("2026-10"), or null when the scope has no data at all. */
  latest: string | null;
  year: number;
  month: number;
  years: number[];
  period: { from: string; to: string };
  kpis: {
    fob: number | null;
    fob_yoy: number | null;
    previous: number;
    share_itajai: number | null;
    price_per_kg: number | null;
    freight_share: number | null;
    hhi: number | null;
    countries: number;
  };
  partners: Partner[];
  months: string[];
  series: MonthPoint[];
  surface: { countries: string[]; grid: number[][] };
  split: { by: 'sh4' | 'country_iso3'; rows: SplitRow[] };
  sh2Options: string[];
  /** ISO alpha-3 → country name in Portuguese (from Comex Stat, cached in ref_codes). */
  names: Record<string, string>;
  /** Date the Comex Stat base was last updated (ref_codes meta), when known. */
  updated: string | null;
};

const hasSh4 = (scope: string) => scope === 'urf_detail' || scope === 'city_detail';

export async function brasilData(db: Db, f: BrasilFilters): Promise<BrasilData> {
  const rec = RECORTES.find((r) => r.value === f.recorte)!;
  const repo = comexRepo(db);
  const refs = refCodesRepo(db, 'comexstat');
  const [latest, countryCodes, urf, updated] = await Promise.all([repo.lastYm(rec.scope, f.flow), refs.all('country'), refs.get('urf', 'itajai'), refs.get('meta', 'updated')]);
  // Without data the period ends this month (not December): the empty state must not name months still ahead.
  const today = todayLocal(appNow());
  const latestYear = latest ? Number(latest.slice(0, 4)) : Number(today.slice(0, 4));
  const year = f.year !== null && f.year <= latestYear ? f.year : latestYear;
  const maxMonth = year === latestYear ? Number((latest ?? today).slice(5, 7)) : 12;
  const month = Math.min(f.month ?? maxMonth, maxMonth);
  const mm = String(month).padStart(2, '0');
  const period = { from: `${year}-01-01`, to: `${year}-${mm}-01` };
  const names = Object.fromEntries(countryCodes.filter((c) => c.code !== '-').map((c) => [c.code, c.label ?? c.code]));
  const base = {
    filters: f,
    latest,
    year,
    month,
    years: latest ? [latestYear, latestYear - 1] : [],
    period,
    names,
    updated: updated?.code ?? null,
  };
  if (!latest) {
    return {
      ...base,
      kpis: { fob: null, fob_yoy: null, previous: 0, share_itajai: null, price_per_kg: null, freight_share: null, hhi: null, countries: 0 },
      partners: [],
      months: periodMonths(period),
      series: periodMonths(period).map((ym) => ({ ym, fob_usd: null, previous_usd: null })),
      surface: { countries: [], grid: [] },
      split: { by: hasSh4(rec.scope) ? 'sh4' : 'country_iso3', rows: [] },
      sh2Options: [],
    };
  }

  const [scopeRows, urfRows] = await Promise.all([
    repo.rows({ scope: rec.scope, flow: f.flow, from: `${year - 1}-01-01`, to: period.to }),
    repo.rows({ scope: 'br_urf', flow: f.flow, from: period.from, to: period.to }),
  ]);
  const sh2Options = hasSh4(rec.scope) ? [...new Set(scopeRows.map((r) => sh2Of(r.sh4)).filter((x): x is string => x !== null))].sort() : [];
  const rows: ComexRow[] = f.sh2 && hasSh4(rec.scope) ? scopeRows.filter((r) => sh2Of(r.sh4) === f.sh2) : scopeRows;

  const yoy = fobYoy(rows, period);
  const h = hhi(rows, period);
  const all = partners(rows, period);
  const months = periodMonths(period);
  const top = all.slice(0, SURFACE_COUNTRIES).map((p) => p.iso3);
  return {
    ...base,
    kpis: {
      fob: fob(rows, period).value,
      fob_yoy: yoy.value,
      previous: yoy.detail?.previous ?? 0,
      share_itajai: shareItajai(urfRows, { ...period, ...(urf ? { urf: urf.code } : {}) }).value,
      price_per_kg: pricePerKg(rows, period).value,
      freight_share: f.flow === 'import' ? freightShare(rows, period).value : null,
      hhi: h.value,
      countries: h.n,
    },
    partners: all.slice(0, TOP_PARTNERS),
    months,
    series: monthlyWithPrevious(rows, period),
    surface: { countries: top, grid: monthCountryGrid(rows, months, top) },
    split: hasSh4(rec.scope) ? { by: 'sh4', rows: splitBy(rows, 'sh4', period, SPLIT_ROWS) } : { by: 'country_iso3', rows: splitBy(rows, 'country_iso3', period, SPLIT_ROWS) },
    sh2Options,
  };
}
