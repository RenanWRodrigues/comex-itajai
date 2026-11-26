import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { durationResult, mean, percentile, ratio } from './stats';

describe('mean', () => {
  it('média simples e null sem valores', () => {
    expect(mean([1, 2, 6])).toBe(3);
    expect(mean([])).toBeNull();
  });
});

describe('percentile', () => {
  it('interpola entre as posições vizinhas (como PERCENTIL.INC)', () => {
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBeCloseTo(9.1, 10);
    expect(percentile([10, 1], 0.5)).toBe(5.5);
    expect(percentile([7], 0.9)).toBe(7);
    expect(percentile([], 0.9)).toBeNull();
  });
  it('não altera a lista recebida', () => {
    const v = [3, 1, 2];
    percentile(v, 0.5);
    expect(v).toEqual([3, 1, 2]);
  });
  it('fica entre o mínimo e o máximo', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -1e6, max: 1e6, noNaN: true }), { minLength: 1 }), fc.double({ min: 0, max: 1, noNaN: true }), (v, p) => {
        const q = percentile(v, p)!;
        return q >= Math.min(...v) - 1e-9 && q <= Math.max(...v) + 1e-9;
      }),
    );
  });
});

describe('ratio e durationResult', () => {
  it('denominador zero vira null, nunca 0', () => {
    expect(ratio(0, 0)).toBeNull();
    expect(ratio(1, 4)).toBe(0.25);
  });
  it('resultado de prazo traz média, p90 e n', () => {
    expect(durationResult([1, 3])).toEqual({ value: 2, p90: 2.8, n: 2 });
    expect(durationResult([], { missing: 1 })).toEqual({ value: null, p90: null, n: 0, detail: { missing: 1 } });
  });
});
