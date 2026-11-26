import { describe, expect, it } from 'vitest';
import { comex, NOV } from '../testing/builders';
import { compute, meta } from './price_per_kg';

describe('price_per_kg', () => {
  it('é a média ponderada (Σ FOB ÷ Σ kg), não a média dos preços', () => {
    const rows = [comex({ fob_usd: 100, kg: 100 }), comex({ fob_usd: 900, kg: 100 })];
    expect(compute(rows, NOV)).toEqual({ value: 5, n: 2 });
  });
  it('null sem peso', () => expect(compute([comex({ fob_usd: 10, kg: 0 })], NOV).value).toBeNull());
  it('em US$/kg', () => expect(meta.unit).toBe('usd_per_kg'));
});
