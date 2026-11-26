import { describe, expect, it } from 'vitest';
import { call, NOV } from '../testing/builders';
import { compute, meta } from './berth_wait';

describe('berth_wait', () => {
  it('atracação − chegada por escala', () => {
    const rows = [
      call({ arrived_at: '2026-11-03T06:00:00-03:00', berthed_at: '2026-11-04T18:00:00-03:00' }), // 1.5
      call({ arrived_at: '2026-11-10T06:00:00-03:00', berthed_at: '2026-11-10T18:00:00-03:00' }), // 0.5
      call({ arrived_at: '2026-11-20T06:00:00-03:00', berthed_at: null }), // still waiting
    ];
    expect(compute(rows, NOV)).toMatchObject({ value: 1, n: 2 });
  });
  it('lê escalas da ANTAQ', () => expect(meta.input).toBe('port_calls'));
});
