/**
 * Seeded generator (Park–Miller "minimal standard", same as the prototype): the same seed always gives the same
 * numbers on any machine. Never use Math.random in simulated data (docs/TESTING.md).
 */
export type Rng = {
  /** Uniform in (0, 1). */
  next(): number;
  /** Integer in [min, max]. */
  int(min: number, max: number): number;
  /** Weighted choice: [[value, weight], …]. */
  pick<T>(weighted: readonly (readonly [T, number])[]): T;
  /** Deterministic UUID (v4 layout). */
  uuid(): string;
};

const M = 2147483647;

/**
 * Independent seed for item `index` of a run (MurmurHash3 finaliser over seed and index). Seeding sub-streams
 * with draws of the same generator would make them overlap: stream n would replay the numbers that seed n+1.
 */
export function deriveSeed(seed: number, index: number): number {
  let h = (seed ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) % (M - 1)) + 1;
}

export function createRng(seed: number): Rng {
  let s = Math.abs(Math.trunc(seed)) % M;
  if (s === 0) s = 1; // 0 would stay 0 forever
  const next = () => (s = (s * 16807) % M) / M;
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick(weighted) {
      let t = next() * weighted.reduce((a, [, w]) => a + w, 0);
      for (const [v, w] of weighted) if ((t -= w) <= 0) return v;
      return weighted[0]![0];
    },
    uuid() {
      const hex = Array.from({ length: 32 }, () => Math.floor(next() * 16).toString(16));
      hex[12] = '4';
      hex[16] = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
      const h = hex.join('');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    },
  };
}
