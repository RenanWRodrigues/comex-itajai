import { describe, expect, it } from 'vitest';
import { OPTS, SCENARIO } from '../testing/dd-scenario';
import { compute, meta } from './dd_cost_per_teu';

describe('dd_cost_per_teu', () => {
  it('custo ÷ TEUs dos contêineres do período, inclusive os que não custaram nada', () => {
    // A (40HC = 2) + B (20DC = 1) + C (40HC = 2) = 5 TEU; cost US$ 1.100.
    expect(compute(SCENARIO, OPTS)).toEqual({ value: 220, n: 5, detail: { teus: 5, cost_usd: 1100 } });
  });
  it('null sem TEUs', () => expect(compute([], OPTS).value).toBeNull());
  it('menor é melhor', () => expect(meta.better).toBe('lower'));
});
