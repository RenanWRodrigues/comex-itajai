import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { comex, NOV } from '../testing/builders';
import { compute, meta } from './volume_price_split';

describe('volume_price_split', () => {
  it('Δvalor 100.000 = volume 40.000 + preço 60.000 (P1)', () => {
    const rows = [
      comex({ year_month: '2025-11', kg: 100_000, fob_usd: 200_000 }),
      comex({ year_month: '2026-11', kg: 120_000, fob_usd: 300_000 }),
    ];
    const r = compute(rows, NOV);
    expect(r.value).toBe(100_000);
    expect(r.detail).toMatchObject({ fob0: 200_000, fob1: 300_000, kg0: 100_000, kg1: 120_000 });
    expect(r.detail!.volume).toBeCloseTo(40_000, 6);
    expect(r.detail!.price).toBeCloseTo(60_000, 6);
  });
  it('as duas partes sempre somam a variação total', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e7 }), fc.integer({ min: 0, max: 1e8 }), fc.integer({ min: 1, max: 1e7 }), fc.integer({ min: 0, max: 1e8 }), (kg0, fob0, kg1, fob1) => {
        const r = compute(
          [comex({ year_month: '2025-11', kg: kg0, fob_usd: fob0 }), comex({ year_month: '2026-11', kg: kg1, fob_usd: fob1 })],
          NOV,
        );
        return Math.abs(r.detail!.volume + r.detail!.price - r.value!) <= 1e-6 * Math.max(1, fob0, fob1);
      }),
    );
  });
  it('null sem peso em um dos períodos', () => {
    expect(compute([comex({ year_month: '2026-11', kg: 10, fob_usd: 10 })], NOV).value).toBeNull();
  });
  it('em US$', () => expect(meta.unit).toBe('usd'));
});
