import { describe, expect, it } from 'vitest';
import { comex } from '../testing/builders';
import { compute, meta } from './fob';
import { monthInPeriod } from './shared';

const Q4 = { from: '2026-10-01', to: '2026-12-31' };

describe('fob', () => {
  it('soma o FOB dos meses do período', () => {
    const rows = [
      comex({ year_month: '2026-10', fob_usd: 1000, kg: 10 }),
      comex({ year_month: '2026-11', fob_usd: 500, kg: 5 }),
      comex({ year_month: '2026-09', fob_usd: 9999, kg: 1 }), // outside
    ];
    expect(compute(rows, Q4)).toEqual({ value: 1500, n: 2, detail: { kg: 15 } });
  });
  it('null sem linhas no período', () => expect(compute([], Q4).value).toBeNull());
  it('um mês entra quando o dia 1 está no período', () => {
    expect(monthInPeriod('2026-11', '2026-11-01', '2026-11-26')).toBe(true);
    expect(monthInPeriod('2026-08', '2026-08-28', '2026-11-26')).toBe(false);
  });
  it('lê o Comex Stat', () => expect(meta.input).toBe('comex'));
});
