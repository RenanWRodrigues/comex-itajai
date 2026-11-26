import { describe, expect, it } from 'vitest';
import { NOV, ship } from '../testing/builders';
import { compute, meta } from './lead_time';

describe('lead_time', () => {
  it('entrega − ATD em dias, pela data de entrega', () => {
    const rows = [
      ship({ atd: '2026-10-01T10:00:00-03:00', delivered_at: '2026-11-10T10:00:00-03:00' }), // 40
      ship({ atd: '2026-10-20T10:00:00-03:00', delivered_at: '2026-12-02T10:00:00-03:00' }), // outside
    ];
    expect(compute(rows, NOV)).toMatchObject({ value: 40, p90: 40, n: 1 });
  });
  it('null sem entregas no período', () => expect(compute([], NOV).value).toBeNull());
  it('tem a data de entrega como referência', () => expect(meta.refDate).toBe('delivered_at'));
});
