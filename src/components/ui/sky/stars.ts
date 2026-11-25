/** Pure star-field generator for <Sky />. Deterministic per seed so screenshots are stable. */

export type Star = { x: number; y: number; r: number; a: number };

/** One star per this many px² (docs/DESIGN_SYSTEM.md: ≈ 1 star every 1.400 px²). */
export const STAR_AREA_PX = 1400;

const MOD = 2147483647;

/**
 * Park–Miller minimal-standard generator — the same one the prototype uses (seed * 16807 % (2³¹−1)).
 * Returns values in the open interval (0, 1).
 */
export function createRng(seed: number): () => number {
  let s = Math.abs(Math.trunc(seed)) % MOD;
  if (s === 0) s = 1;
  return () => {
    s = (s * 16807) % MOD;
    return s / MOD;
  };
}

export function generateStars(seed: number, w: number, h: number): Star[] {
  const count = Math.round((Math.max(0, w) * Math.max(0, h)) / STAR_AREA_PX);
  const rnd = createRng(seed);
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    // Most stars are faint pinpoints; roughly 1 in 25 is a brighter, larger one.
    const bright = rnd() < 0.04;
    const r = bright ? 1 + rnd() * 0.6 : 0.3 + rnd() * 0.6;
    const a = bright ? 0.75 + rnd() * 0.25 : 0.2 + rnd() * 0.55;
    stars.push({ x, y, r, a });
  }
  return stars;
}
