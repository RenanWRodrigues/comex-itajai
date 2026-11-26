import { describe, expect, it } from 'vitest';
import { NOV, ship } from '../testing/builders';
import { compute, meta } from './transit_deviation';

describe('transit_deviation', () => {
  it('trânsito real menos o contratado (positivo = mais lento)', () => {
    const rows = [
      ship({ atd: '2026-10-01T10:00:00-03:00', ata: '2026-11-05T10:00:00-03:00', contract_transit_days: 30 }), // +5
      ship({ atd: '2026-10-10T10:00:00-03:00', ata: '2026-11-08T10:00:00-03:00', contract_transit_days: 31 }), // −2
    ];
    expect(compute(rows, NOV)).toMatchObject({ value: 1.5, n: 2 });
  });
  it('sem trânsito contratado a linha fica de fora e é contada como faltante', () => {
    const r = compute([ship({ atd: '2026-10-01T10:00:00-03:00', ata: '2026-11-05T10:00:00-03:00' })], NOV);
    expect(r).toMatchObject({ value: null, n: 0, detail: { missing: 1, invalid: 0 } });
  });
  it('tem meta coerente', () => expect(meta.id).toBe('transit_deviation'));
});
