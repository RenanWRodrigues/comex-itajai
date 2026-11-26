import { describe, expect, it } from 'vitest';
import { comex } from '../testing/builders';
import { compute, meta } from './fob_yoy';

const JAN_OCT = { from: '2026-01-01', to: '2026-10-31' };

describe('fob_yoy', () => {
  it('compara com o mesmo período do ano anterior', () => {
    const rows = [
      comex({ year_month: '2025-03', fob_usd: 800 }),
      comex({ year_month: '2025-11', fob_usd: 5000 }), // outside the previous window
      comex({ year_month: '2026-03', fob_usd: 1000 }),
    ];
    const r = compute(rows, JAN_OCT);
    expect(r.value).toBeCloseTo(0.25, 12);
    expect(r.detail).toEqual({ current: 1000, previous: 800 });
  });
  it('queda vira variação negativa', () => {
    const rows = [comex({ year_month: '2025-05', fob_usd: 1000 }), comex({ year_month: '2026-05', fob_usd: 600 })];
    expect(compute(rows, JAN_OCT).value).toBeCloseTo(-0.4, 12);
  });
  it('null sem base no ano anterior', () => {
    expect(compute([comex({ year_month: '2026-05', fob_usd: 600 })], JAN_OCT).value).toBeNull();
  });
  it('é variação com sinal', () => expect(meta.unit).toBe('pct_change'));
});
