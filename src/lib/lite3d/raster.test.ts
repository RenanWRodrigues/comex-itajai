import { afterEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createGlobeRaster } from './raster';
import { DEG } from './math';

const G = 64;
const TW = 128;
const TH = 64;

/** Original algorithm (trigonometry on every pixel, every frame): the reference the cache must reproduce. */
function reference(out: Uint8ClampedArray, tex: Uint8ClampedArray, lonDeg: number, latDeg: number) {
  const L = [-0.45, 0.55, 0.7];
  const ln = Math.hypot(L[0]!, L[1]!, L[2]!);
  const [lx, ly, lz] = [L[0]! / ln, L[1]! / ln, L[2]! / ln];
  const c = Math.cos(latDeg * DEG);
  const s = Math.sin(latDeg * DEG);
  const l0 = lonDeg * DEG;
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const x = (i + 0.5 - G / 2) / (G / 2);
      const y = -(j + 0.5 - G / 2) / (G / 2);
      const r2 = x * x + y * y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1 - r2);
      const dif = Math.max(0, x * lx + y * ly + z * lz);
      const sh = 0.32 + 0.9 * dif;
      const sp = Math.pow(Math.max(0, z * 0.2 + dif * 0.8), 24) * 0.35;
      const rim = Math.pow(1 - z, 2.2);
      const lat = Math.asin(y * c + z * s);
      const lon = l0 + Math.atan2(x, -y * s + z * c);
      const tx = (((((lon / (2 * Math.PI) + 0.5) % 1) + 1) % 1) * TW) | 0;
      const ty = Math.min(TH - 1, ((0.5 - lat / Math.PI) * TH) | 0);
      const t = (ty * TW + tx) * 4;
      const o = (j * G + i) * 4;
      out[o] = Math.min(255, tex[t]! * sh + 255 * sp + 60 * rim);
      out[o + 1] = Math.min(255, tex[t + 1]! * sh + 255 * sp + 110 * rim);
      out[o + 2] = Math.min(255, tex[t + 2]! * sh + 255 * sp + 255 * rim);
      out[o + 3] = 255;
    }
}

/** Deterministic texture where every texel differs from its neighbours (a wrong column/row always shows). */
function texture() {
  const tex = new Uint8ClampedArray(TW * TH * 4);
  for (let k = 0; k < tex.length; k++) tex[k] = (k * 2654435761) >>> 24;
  return tex;
}

/** Pixels whose colour differs from the reference. */
function mismatches(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let n = 0;
  for (let k = 0; k < a.length; k += 4) if (a[k] !== b[k] || a[k + 1] !== b[k + 1] || a[k + 2] !== b[k + 2]) n++;
  return n;
}

afterEach(() => vi.restoreAllMocks());

describe('createGlobeRaster', () => {
  const tex = texture();

  it('cobre só o disco do globo e deixa os cantos transparentes', () => {
    const r = createGlobeRaster(G, TW, TH);
    const out = new Uint8ClampedArray(G * G * 4);
    r.render(out, tex, 0, 0);
    const disc = Math.PI * (G / 2) ** 2; // pixel-centre count on a grid: within ~2% of the area
    expect(Math.abs(r.pixels - disc) / disc).toBeLessThan(0.02);
    expect(out[3]).toBe(0); // top-left corner
    expect(out[((G / 2) * G + G / 2) * 4 + 3]).toBe(255); // centre
  });

  it('reproduz o algoritmo original em qualquer rotação', () => {
    const r = createGlobeRaster(G, TW, TH);
    fc.assert(
      fc.property(fc.double({ min: -720, max: 720, noNaN: true }), fc.double({ min: -89, max: 89, noNaN: true }), (lon, lat) => {
        const got = new Uint8ClampedArray(G * G * 4);
        const want = new Uint8ClampedArray(G * G * 4);
        r.render(got, tex, lon, lat);
        reference(want, tex, lon, lat);
        // Same texel everywhere except, at most, float rounding exactly on a texel border.
        return mismatches(got, want) <= r.pixels * 0.002;
      }),
    );
  });

  it('girando só em longitude não refaz a trigonometria', () => {
    const r = createGlobeRaster(G, TW, TH);
    const out = new Uint8ClampedArray(G * G * 4);
    r.render(out, tex, 10, -8);
    const atan2 = vi.spyOn(Math, 'atan2');
    const asin = vi.spyOn(Math, 'asin');
    for (let lon = 10; lon > -350; lon -= 7) r.render(out, tex, lon, -8);
    expect(atan2).not.toHaveBeenCalled();
    expect(asin).not.toHaveBeenCalled();
    r.render(out, tex, 10, -7); // latitude changed: cache rebuilt once
    expect(atan2).toHaveBeenCalledTimes(r.pixels);
  });
});
