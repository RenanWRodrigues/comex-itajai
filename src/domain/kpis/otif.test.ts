import { describe, expect, it } from 'vitest';
import { NOV, ship } from '../testing/builders';
import { compute, meta } from './otif';

const row = (delivered: string, ordered: number | null, got: number | null) =>
  ship({ promised_date: '2026-11-10', delivered_at: delivered, qty_ordered: ordered, qty_delivered: got });

describe('otif', () => {
  it('exige prazo e quantidade completa (O3)', () => {
    const rows = [
      row('2026-11-10T10:00:00-03:00', 100, 100), // OTIF
      row('2026-11-10T10:00:00-03:00', 100, 98), // on time, not in full (O3)
      row('2026-11-12T10:00:00-03:00', 100, 100), // in full, late
      row('2026-11-10T10:00:00-03:00', 100, 120), // over-delivery counts as in full
    ];
    expect(compute(rows, NOV)).toEqual({ value: 0.5, n: 4, detail: { on_time: 3, in_full: 3 } });
  });
  it('deixa fora quem não tem as duas quantidades', () => {
    const r = compute([row('2026-11-10T10:00:00-03:00', null, 10), row('2026-11-10T10:00:00-03:00', 10, null)], NOV);
    expect(r).toMatchObject({ value: null, n: 0 });
  });
  it('null sem linhas', () => expect(compute([], NOV).value).toBeNull());
  it('tem meta de 95%', () => expect(meta).toMatchObject({ id: 'otif', target: 0.95, better: 'higher' }));
});
