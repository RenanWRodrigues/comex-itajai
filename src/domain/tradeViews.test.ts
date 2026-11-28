import { describe, expect, it } from 'vitest';
import { compute as fob } from './kpis/fob';
import { monthCountryGrid, monthlyWithPrevious, partners, periodMonths, sh2Of, splitBy, trendOf } from './tradeViews';
import type { ComexRow } from './types';

const r = (ym: string, country: string | null, fob_usd: number, kg: number, sh4: string | null = null): ComexRow => ({ ym, flow: 'import', country_iso3: country, fob_usd, kg, sh4 });
const P = { from: '2026-01-01', to: '2026-03-01' };

const rows: ComexRow[] = [
  // 2026 (jan–mar)
  r('2026-01', 'CHN', 600, 300, '8471'),
  r('2026-02', 'CHN', 600, 300, '8471'),
  r('2026-01', 'USA', 200, 100, '3004'),
  r('2026-03', 'DEU', 100, 10, '8471'),
  r('2026-02', null, 50, 5, '8471'),
  // 2025 (same months)
  r('2025-01', 'CHN', 1000, 1000, '8471'),
  r('2025-02', 'USA', 200, 100, '3004'),
  r('2025-03', 'ARG', 300, 300, '3004'),
  // outside both periods
  r('2025-07', 'CHN', 999, 1),
];

describe('trendOf', () => {
  it('±5% é estável; sem ano anterior é novo; sumiu é queda', () => {
    expect(trendOf(0.2, 10)).toBe('up');
    expect(trendOf(0.05, 10)).toBe('flat');
    expect(trendOf(-0.05, 10)).toBe('flat');
    expect(trendOf(-0.06, 10)).toBe('down');
    expect(trendOf(null, 0)).toBe('new');
    expect(trendOf(null, 10)).toBe('down');
  });
});

describe('partners', () => {
  it('ranking por FOB com variação a/a, participação e preço; país que sumiu entra com zero', () => {
    const p = partners(rows, P);
    expect(p.map((x) => x.iso3)).toEqual(['CHN', 'USA', 'DEU', 'ARG']);
    expect(p[0]).toMatchObject({ fob_usd: 1200, previous_usd: 1000, kg: 600, price_per_kg: 2, trend: 'up' });
    expect(p[0]!.yoy).toBeCloseTo(0.2);
    expect(p[0]!.share).toBeCloseTo(1200 / 1550); // the total includes the 50 without country
    expect(p[1]).toMatchObject({ iso3: 'USA', yoy: 0, trend: 'flat' });
    expect(p[2]).toMatchObject({ iso3: 'DEU', yoy: null, trend: 'new' });
    expect(p[3]).toMatchObject({ iso3: 'ARG', fob_usd: 0, previous_usd: 300, yoy: -1, trend: 'down' });
    // total of the ranking + rows without country = fob of the period
    expect(p.reduce((a, x) => a + x.fob_usd, 0) + 50).toBe(fob(rows, P).value);
  });
  it('sem linhas → vazio', () => expect(partners([], P)).toEqual([]));
});

describe('meses e séries', () => {
  it('meses do período e série com o ano anterior', () => {
    expect(periodMonths({ from: '2025-11-01', to: '2026-02-01' })).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(monthlyWithPrevious(rows, P)).toEqual([
      { ym: '2026-01', fob_usd: 800, previous_usd: 1000 },
      { ym: '2026-02', fob_usd: 650, previous_usd: 200 },
      { ym: '2026-03', fob_usd: 100, previous_usd: 300 },
    ]);
    expect(monthlyWithPrevious([], P)[0]).toEqual({ ym: '2026-01', fob_usd: null, previous_usd: null });
  });
  it('grade mês × país para a superfície 3D', () => {
    expect(monthCountryGrid(rows, ['2026-01', '2026-02', '2026-03'], ['CHN', 'DEU', 'XXX'])).toEqual([
      [600, 600, 0],
      [0, 0, 100],
      [0, 0, 0],
    ]);
  });
});

describe('splitBy', () => {
  it('por SH4: volume + preço = variação total em cada linha', () => {
    const s = splitBy(rows, 'sh4', P);
    expect(s.map((x) => x.key)).toEqual(['8471', '3004']);
    for (const x of s) expect(x.volume + x.price).toBeCloseTo(x.total, 6);
    // 8471: 2025 1000 US$ / 1000 kg; 2026 1350 US$ / 615 kg → Δ 350
    expect(s[0]).toMatchObject({ total: 350, fob_usd: 1350, previous_usd: 1000 });
  });
  it('por país, com limite; grupo sem kg em um dos anos fica de fora', () => {
    const s = splitBy(rows, 'country_iso3', P, 1);
    expect(s.map((x) => x.key)).toEqual(['CHN']);
    expect(splitBy(rows, 'country_iso3', P).map((x) => x.key)).toEqual(['CHN', 'USA']); // DEU: no 2025; ARG: no kg in 2026
  });
  it('sh2Of', () => {
    expect(sh2Of('8471')).toBe('84');
    expect(sh2Of('84')).toBeNull();
    expect(sh2Of(null)).toBeNull();
  });
});
