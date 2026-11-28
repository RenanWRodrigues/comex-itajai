import { describe, expect, it } from 'vitest';
import { call, NOV } from '../testing/builders';
import { compute, meta } from './berth_stay';

describe('berth_stay', () => {
  it('desatracação − atracação por escala; escala ainda atracada fica de fora', () => {
    const rows = [
      call({ berthed_at: '2026-11-03T06:00:00-03:00', unberthed_at: '2026-11-04T06:00:00-03:00' }), // 1.0
      call({ berthed_at: '2026-11-10T06:00:00-03:00', unberthed_at: '2026-11-10T18:00:00-03:00' }), // 0.5
      call({ berthed_at: '2026-11-20T06:00:00-03:00', unberthed_at: null }),
      call({ berthed_at: null, unberthed_at: '2026-11-21T06:00:00-03:00' }), // no start: missing
    ];
    expect(compute(rows, NOV)).toMatchObject({ value: 0.75, n: 2, detail: { missing: 1, invalid: 0 } });
  });
  it('data de referência é a desatracação', () => {
    expect(compute([call({ berthed_at: '2026-10-31T06:00:00-03:00', unberthed_at: '2026-11-01T06:00:00-03:00' })], NOV).n).toBe(1);
    expect(meta.input).toBe('port_calls');
  });
});
