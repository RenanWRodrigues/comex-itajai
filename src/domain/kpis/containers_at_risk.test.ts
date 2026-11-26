import { describe, expect, it } from 'vitest';
import { container } from '../testing/builders';
import { OPTS, SCENARIO } from '../testing/dd-scenario';
import { compute, meta } from './containers_at_risk';

describe('containers_at_risk', () => {
  it('conta os abertos com free time ≤ limite, inclusive os já excedidos', () => {
    const rows = [
      ...SCENARIO, // C is open and exceeded (−4)
      container({ discharged_at: '2026-11-27T08:00:00-03:00' }), // 4 used, 3 left → at risk
      container({ discharged_at: '2026-11-29T08:00:00-03:00' }), // 2 used, 5 left → fine
    ];
    expect(compute(rows, OPTS)).toEqual({ value: 2, n: 3, detail: { exceeded: 1 } });
  });
  it('o limite vem das opções', () => {
    const rows = [container({ discharged_at: '2026-11-29T08:00:00-03:00' })];
    expect(compute(rows, { ...OPTS, threshold: 5 }).value).toBe(1);
  });
  it('zero (não null) quando nada está em aberto', () => {
    expect(compute([], OPTS)).toEqual({ value: 0, n: 0, detail: { exceeded: 0 } });
  });
  it('é uma contagem', () => expect(meta.unit).toBe('count'));
});
