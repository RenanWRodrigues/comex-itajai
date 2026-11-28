import { describe, expect, it } from 'vitest';
import { comexBreakdown, comexSeries } from './comexViews';
import type { ComexRow } from './types';

const row = (over: Partial<ComexRow>): ComexRow => ({ ym: '2026-09', flow: 'import', fob_usd: 0, kg: 0, ...over });

const rows: ComexRow[] = [
  row({ ym: '2026-09', country_iso3: 'CHN', fob_usd: 600, kg: 300, freight_usd: 60 }),
  row({ ym: '2026-09', country_iso3: 'USA', fob_usd: 300, kg: 100, freight_usd: null }),
  row({ ym: '2026-10', country_iso3: 'CHN', fob_usd: 100, kg: 50, freight_usd: 10 }),
  row({ ym: '2026-10', country_iso3: null, fob_usd: 0, kg: 0 }),
  row({ ym: '2026-07', country_iso3: 'DEU', fob_usd: 999, kg: 1 }), // outside the period
];

describe('comexSeries', () => {
  it('um ponto por mês com FOB, kg, preço/kg e frete sobre FOB', () => {
    expect(comexSeries(rows, '2026-08-01', '2026-10-31')).toEqual([
      { ym: '2026-09', fob_usd: 900, kg: 400, price_per_kg: 2.25, freight_share: 0.1, rows: 2 },
      { ym: '2026-10', fob_usd: 100, kg: 50, price_per_kg: 2, freight_share: 0.1, rows: 2 },
    ]);
  });
  it('sem dados → lista vazia; mês sem kg → preço nulo', () => {
    expect(comexSeries([], '2026-01-01', '2026-12-31')).toEqual([]);
    expect(comexSeries([row({ fob_usd: 5, kg: 0 })], '2026-09-01', '2026-09-30')[0]!.price_per_kg).toBeNull();
  });
});

describe('comexBreakdown', () => {
  it('ordena por FOB, calcula participação e junta a cauda em "outros"', () => {
    const b = comexBreakdown(rows, 'country_iso3', { from: '2026-08-01', to: '2026-10-31', limit: 1 });
    expect(b.total_fob_usd).toBe(1000);
    expect(b.items).toEqual([{ key: 'CHN', fob_usd: 700, kg: 350, share: 0.7, price_per_kg: 2 }]);
    expect(b.others).toEqual({ count: 2, fob_usd: 300, share: 0.3 });
  });
  it('sem cauda, "outros" vem zerado com participação nula', () => {
    const b = comexBreakdown(rows, 'country_iso3', { from: '2026-08-01', to: '2026-10-31', limit: 10 });
    expect(b.items.map((i) => i.key)).toEqual(['CHN', 'USA', null]);
    expect(b.others).toEqual({ count: 0, fob_usd: 0, share: null });
  });
});
