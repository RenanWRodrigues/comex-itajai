import { describe, expect, it } from 'vitest';
import { container } from '../testing/builders';
import { OPTS, SCENARIO } from '../testing/dd-scenario';
import { compute, meta } from './free_time_usage';

describe('free_time_usage', () => {
  it('média de dias usados ÷ free time dos segmentos do período', () => {
    // A: 10/7, 11/7; B: 3/7, 3/7; C: 11/7 → (10+11+3+3+11)/7/5
    const r = compute(SCENARIO, OPTS);
    expect(r.value).toBeCloseTo(38 / 35, 12);
    expect(r.n).toBe(5);
  });
  it('ignora segmento sem free time (evita divisão por zero)', () => {
    const r = compute([container({ discharged_at: '2026-11-20T08:00:00-03:00', free_days_demurrage: 0 })], OPTS);
    expect(r).toEqual({ value: null, n: 0 });
  });
  it('é uma razão que pode passar de 100%', () => expect(meta.unit).toBe('ratio'));
});
