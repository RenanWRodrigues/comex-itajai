import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { generateStars, createRng, STAR_AREA_PX } from './stars';

describe('generateStars', () => {
  it('gera as mesmas estrelas para a mesma semente', () => {
    expect(generateStars(7, 1440, 900)).toEqual(generateStars(7, 1440, 900));
  });

  it('gera ~1 estrela por 1.400 px²', () => {
    const n = generateStars(7, 1400, 1000).length;
    expect(n).toBeGreaterThan(900);
    expect(n).toBeLessThan(1100);
  });

  it('muda o céu quando muda a semente', () => {
    expect(generateStars(7, 400, 300)).not.toEqual(generateStars(8, 400, 300));
  });

  it('não gera estrelas em área vazia', () => {
    expect(generateStars(7, 0, 900)).toEqual([]);
  });

  it('mantém toda estrela dentro da área, com raio e brilho válidos', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 2 ** 31 - 2 }),
        fc.integer({ min: 1, max: 800 }),
        fc.integer({ min: 1, max: 800 }),
        (seed, w, h) => {
          const stars = generateStars(seed, w, h);
          expect(stars.length).toBe(Math.round((w * h) / STAR_AREA_PX));
          return stars.every(
            (s) => s.x >= 0 && s.x < w && s.y >= 0 && s.y < h && s.r > 0 && s.r <= 1.6 && s.a > 0 && s.a <= 1,
          );
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('createRng (Park–Miller, o mesmo do protótipo)', () => {
  it('é determinístico e fica em (0, 1)', () => {
    const a = createRng(20261124);
    const b = createRng(20261124);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(xs.every((x) => x > 0 && x < 1)).toBe(true);
  });

  it('normaliza sementes fora do intervalo válido', () => {
    expect(createRng(0)()).toBeGreaterThan(0);
    expect(createRng(-5)()).toBeGreaterThan(0);
  });
});
