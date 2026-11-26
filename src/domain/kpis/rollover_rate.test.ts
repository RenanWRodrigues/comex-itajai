import { describe, expect, it } from 'vitest';
import { NOV, ship } from '../testing/builders';
import { compute, meta } from './rollover_rate';

describe('rollover_rate', () => {
  it('bookings rolados ÷ bookings pelo ETD do período', () => {
    const rows = [
      ship({ etd: '2026-11-02T10:00:00-03:00', rolled: true }),
      ship({ etd: '2026-11-03T10:00:00-03:00' }),
      ship({ etd: '2026-11-04T10:00:00-03:00' }),
      ship({ etd: '2026-11-05T10:00:00-03:00' }),
      ship({ etd: '2026-12-01T10:00:00-03:00', rolled: true }), // outside
      ship({ etd: null, rolled: true }),
    ];
    expect(compute(rows, NOV)).toEqual({ value: 0.25, n: 4, detail: { rolled: 1 } });
  });
  it('null sem bookings', () => expect(compute([], NOV).value).toBeNull());
  it('menor é melhor, meta de 5%', () => expect(meta).toMatchObject({ better: 'lower', target: 0.05 }));
});
