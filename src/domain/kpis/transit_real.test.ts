import { describe, expect, it } from 'vitest';
import { NOV, ship } from '../testing/builders';
import { compute, meta } from './transit_real';

describe('transit_real', () => {
  it('média e p90 de ata − atd em dias, pela ATA no período', () => {
    const rows = [
      ship({ atd: '2026-10-01T10:00:00-03:00', ata: '2026-11-05T10:00:00-03:00' }), // 35
      ship({ atd: '2026-10-10T10:00:00-03:00', ata: '2026-11-10T22:00:00-03:00' }), // 31.5
      ship({ atd: '2026-09-01T10:00:00-03:00', ata: '2026-10-30T10:00:00-03:00' }), // outside
    ];
    const r = compute(rows, NOV);
    expect(r.value).toBeCloseTo(33.25, 10);
    expect(r.p90).toBeCloseTo(34.65, 10);
    expect(r.n).toBe(2);
    expect(r.detail).toEqual({ missing: 0, invalid: 0 });
  });
  it('timestamp faltando sai da média e é contado; fim antes do início é inválido', () => {
    const rows = [
      ship({ atd: null, ata: '2026-11-05T10:00:00-03:00' }),
      ship({ atd: '2026-11-06T10:00:00-03:00', ata: '2026-11-05T10:00:00-03:00' }),
      ship({ atd: '2026-11-01T10:00:00-03:00', ata: null }), // not arrived: not in the period
    ];
    expect(compute(rows, NOV)).toEqual({ value: null, p90: null, n: 0, detail: { missing: 1, invalid: 1 } });
  });
  it('é prazo em dias, menor é melhor', () => expect(meta).toMatchObject({ unit: 'days', better: 'lower' }));
});
