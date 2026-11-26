import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { comex, NOV } from '../testing/builders';
import { compute, meta } from './hhi';

describe('hhi', () => {
  it('participações 50%, 30% e 20% → 3.800 (H1), somando linhas do mesmo país', () => {
    const rows = [
      comex({ country_iso3: 'CHN', fob_usd: 300 }),
      comex({ country_iso3: 'CHN', fob_usd: 200 }),
      comex({ country_iso3: 'USA', fob_usd: 300 }),
      comex({ country_iso3: 'ARG', fob_usd: 200 }),
      comex({ country_iso3: null, fob_usd: 1000 }), // no country: left out
    ];
    const r = compute(rows, NOV);
    expect(r.value).toBeCloseTo(3800, 9);
    expect(r.n).toBe(3);
  });
  it('um único país é concentração máxima', () => {
    expect(compute([comex({ country_iso3: 'CHN', fob_usd: 1 })], NOV).value).toBeCloseTo(10_000, 9);
  });
  it('null sem FOB', () => expect(compute([comex({ country_iso3: 'CHN', fob_usd: 0 })], NOV).value).toBeNull());
  it('fica entre 10.000/n e 10.000', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 1e6 }), { minLength: 1, maxLength: 20 }), (fobs) => {
        const v = compute(
          fobs.map((f, i) => comex({ country_iso3: `C${i}`, fob_usd: f })),
          NOV,
        ).value!;
        return v >= 10_000 / fobs.length - 1e-6 && v <= 10_000 + 1e-6;
      }),
    );
  });
  it('é um índice; menor é melhor', () => expect(meta).toMatchObject({ unit: 'index', better: 'lower' }));
});
