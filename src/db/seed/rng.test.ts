import { describe, expect, it } from 'vitest';
import { createRng, deriveSeed } from './rng';

describe('rng com semente', () => {
  it('repete a sequência para a mesma semente e segue o protótipo (Park–Miller)', () => {
    const a = createRng(20261124);
    const b = createRng(20261124);
    const xs = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(xs);
    // First value of the prototype's rnd(): (20261124 · 16807) mod (2³¹ − 1) / (2³¹ − 1)
    expect(xs[0]).toBeCloseTo(((20261124 * 16807) % 2147483647) / 2147483647, 15);
  });
  it('semente zero não trava em zero', () => {
    const r = createRng(0);
    expect(r.next()).toBeGreaterThan(0);
  });
  it('int e pick respeitam limites e pesos', () => {
    const r = createRng(7);
    const ints = Array.from({ length: 2000 }, () => r.int(3, 5));
    expect(new Set(ints)).toEqual(new Set([3, 4, 5]));
    const picks = Array.from({ length: 4000 }, () => r.pick([['a', 9], ['b', 1]] as const));
    const share = picks.filter((p) => p === 'a').length / picks.length;
    expect(share).toBeGreaterThan(0.86);
    expect(share).toBeLessThan(0.94);
  });
  it('uuid tem o formato v4', () => {
    expect(createRng(3).uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it('sementes derivadas dão sequências independentes (sem a sobreposição de semear com o mesmo gerador)', () => {
    const firsts = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const r = createRng(deriveSeed(20261124, i));
      for (let k = 0; k < 30; k++) firsts.add(Math.round(r.next() * 2147483647));
    }
    expect(firsts.size).toBe(60_000);
    expect(deriveSeed(1, 0)).not.toBe(deriveSeed(1, 1));
    expect(deriveSeed(1, 0)).not.toBe(deriveSeed(2, 0));
  });
});
