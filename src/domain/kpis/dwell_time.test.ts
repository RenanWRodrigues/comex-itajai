import { describe, expect, it } from 'vitest';
import { container, NOV } from '../testing/builders';
import { compute, meta } from './dwell_time';

describe('dwell_time', () => {
  it('saída do terminal − descarga por contêiner', () => {
    const rows = [
      container({ discharged_at: '2026-11-01T08:00:00-03:00', gate_out_at: '2026-11-04T20:00:00-03:00' }), // 3.5
      container({ discharged_at: '2026-11-20T08:00:00-03:00' }), // still in the terminal
    ];
    expect(compute(rows, NOV)).toMatchObject({ value: 3.5, n: 1 });
  });
  it('lê contêineres', () => expect(meta.input).toBe('containers'));
});
