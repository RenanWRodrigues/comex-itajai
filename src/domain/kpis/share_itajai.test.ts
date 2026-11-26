import { describe, expect, it } from 'vitest';
import { comex, NOV } from '../testing/builders';
import { compute, meta } from './share_itajai';

// Test code only: the real code comes from Comex Stat's /general/filters/urf.
const URF = '0000001';

describe('share_itajai', () => {
  const rows = [
    comex({ urf: URF, fob_usd: 300 }),
    comex({ urf: '0000002', fob_usd: 600 }),
    comex({ urf: null, fob_usd: 100 }),
  ];
  it('FOB da URF de Itajaí ÷ FOB Brasil', () => {
    expect(compute(rows, { ...NOV, urf: URF })).toEqual({ value: 0.3, n: 3, detail: { itajai: 300, brazil: 1000 } });
  });
  it('sem o código da URF a participação é desconhecida', () => {
    expect(compute(rows, NOV).value).toBeNull();
  });
  it('null quando o Brasil não exportou nada', () => {
    expect(compute([], { ...NOV, urf: URF }).value).toBeNull();
  });
  it('é proporção entre 0 e 1', () => expect(meta.unit).toBe('pct'));
});
