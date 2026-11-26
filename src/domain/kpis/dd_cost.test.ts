import { describe, expect, it } from 'vitest';
import { OPTS, SCENARIO } from '../testing/dd-scenario';
import { compute, meta } from './dd_cost';

describe('dd_cost', () => {
  it('soma o custo calculado em US$ (unidades, não centavos), com provisório à parte', () => {
    const r = compute(SCENARIO, OPTS);
    // A: 300 + 400; C: 400 provisional.
    expect(r.value).toBe(1100);
    expect(r.n).toBe(3);
    expect(r.detail).toEqual({ by_currency_cents: { USD: 110_000 }, provisional_usd_cents: 40_000, has_other_currencies: false });
  });
  it('outra moeda fica em centavos por moeda e fora do valor em US$ até a conversão', () => {
    const r = compute(SCENARIO, { ...OPTS, from: '2026-10-01', to: '2026-10-31' });
    expect(r.value).toBe(0);
    expect(r.detail).toEqual({ by_currency_cents: { EUR: 130_000 }, provisional_usd_cents: 0, has_other_currencies: true });
  });
  it('null sem contêineres no período', () => expect(compute([], OPTS).value).toBeNull());
  it('valor em US$', () => expect(meta.unit).toBe('usd'));
});
