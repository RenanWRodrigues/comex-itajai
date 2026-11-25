import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { placeLabels } from './labels';

describe('placeLabels', () => {
  it('não sobrepõe rótulos e mantém dentro dos limites', () => {
    const out = placeLabels(
      [
        { x: 10, y: 10, w: 80, h: 18 },
        { x: 15, y: 12, w: 80, h: 18 },
        { x: 990, y: 50, w: 80, h: 18 },
      ],
      { w: 1000, h: 500 },
    );
    const shown = out.filter((l) => l.shown);
    expect(shown).toHaveLength(2);
    shown.forEach((l) => {
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.x + l.w).toBeLessThanOrEqual(1000);
    });
  });

  it('dá prioridade a quem vem primeiro', () => {
    const [a, b] = placeLabels(
      [
        { x: 0, y: 0, w: 50, h: 10 },
        { x: 10, y: 5, w: 50, h: 10 },
      ],
      { w: 200, h: 100 },
    );
    expect(a!.shown).toBe(true);
    expect(b!.shown).toBe(false);
  });

  it('respeita a margem e esconde rótulo maior que a área', () => {
    const [a, b] = placeLabels(
      [
        { x: -20, y: 95, w: 30, h: 10 },
        { x: 0, y: 0, w: 300, h: 10 },
      ],
      { w: 200, h: 100 },
      4,
    );
    expect(a).toMatchObject({ x: 4, y: 86, shown: true });
    expect(b!.shown).toBe(false);
  });

  it('para quaisquer candidatos, os exibidos nunca se sobrepõem nem saem da área', () => {
    const box = fc.record({
      x: fc.integer({ min: -100, max: 1100 }),
      y: fc.integer({ min: -100, max: 600 }),
      w: fc.integer({ min: 1, max: 200 }),
      h: fc.integer({ min: 1, max: 40 }),
    });
    fc.assert(
      fc.property(fc.array(box, { maxLength: 40 }), (cands) => {
        const shown = placeLabels(cands, { w: 1000, h: 500 }).filter((l) => l.shown);
        const inside = shown.every((l) => l.x >= 0 && l.y >= 0 && l.x + l.w <= 1000 && l.y + l.h <= 500);
        const disjoint = shown.every((a, i) =>
          shown.every((b, j) => i === j || !(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y)),
        );
        return inside && disjoint;
      }),
    );
  });
});
