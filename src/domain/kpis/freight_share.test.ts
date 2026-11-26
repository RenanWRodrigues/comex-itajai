import { describe, expect, it } from 'vitest';
import { comex, NOV } from '../testing/builders';
import { compute, meta } from './freight_share';

describe('freight_share', () => {
  it('frete ÷ FOB só da importação com frete informado', () => {
    const rows = [
      comex({ flow: 'import', fob_usd: 1000, freight_usd: 80 }),
      comex({ flow: 'import', fob_usd: 1000, freight_usd: 120 }),
      comex({ flow: 'import', fob_usd: 5000 }), // no freight reported
      comex({ flow: 'export', fob_usd: 1000, freight_usd: 999 }), // exports don't count
    ];
    expect(compute(rows, NOV)).toEqual({ value: 0.1, n: 2 });
  });
  it('null sem importação com frete', () => expect(compute([], NOV).value).toBeNull());
  it('menor é melhor', () => expect(meta.better).toBe('lower'));
});
