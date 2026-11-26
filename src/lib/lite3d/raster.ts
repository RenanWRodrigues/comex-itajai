/**
 * Per-pixel lit raster of the globe (pure: typed arrays in, typed arrays out, no DOM).
 *
 * Spinning only changes the view longitude, and in an equirectangular texture a longitude change is a plain
 * horizontal shift. So the trigonometry (asin/atan2 per pixel) depends on the view latitude alone: it is cached
 * and recomputed only when the latitude changes (drag, "Centralizar"). A spin frame costs one add and two
 * lookups per pixel.
 */
import { DEG } from './math';

const LIGHT = [-0.45, 0.55, 0.7] as const;

export type GlobeRaster = {
  /** Pixels inside the unit disc (the rest of the square stays transparent). */
  readonly pixels: number;
  /** Writes the lit globe into `out` (RGBA, size × size) sampling `tex` (RGBA, texW × texH). */
  render(out: Uint8ClampedArray, tex: Uint8ClampedArray, lonDeg: number, latDeg: number): void;
};

export function createGlobeRaster(size: number, texW: number, texH: number): GlobeRaster {
  const ln = Math.hypot(LIGHT[0], LIGHT[1], LIGHT[2]);
  const [lx, ly, lz] = [LIGHT[0] / ln, LIGHT[1] / ln, LIGHT[2] / ln];

  // Fixed per-pixel geometry and lighting.
  const off: number[] = [];
  const geo: number[] = [];
  const light: number[] = [];
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5 - size / 2) / (size / 2);
      const y = -(j + 0.5 - size / 2) / (size / 2);
      const r2 = x * x + y * y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1 - r2);
      const dif = Math.max(0, x * lx + y * ly + z * lz);
      const spec = 255 * Math.pow(Math.max(0, z * 0.2 + dif * 0.8), 24) * 0.35;
      const rim = Math.pow(1 - z, 2.2);
      off.push((j * size + i) * 4);
      geo.push(x, y, z);
      // shade, then the additive term (specular + rim tint) per channel
      light.push(0.32 + 0.9 * dif, spec + 60 * rim, spec + 110 * rim, spec + 255 * rim);
    }
  const n = off.length;
  const OFF = Int32Array.from(off);
  const GEO = Float64Array.from(geo);
  const LIT = Float64Array.from(light);

  // Latitude-dependent cache: texture column before the longitude shift, and texture row start.
  const U = new Float64Array(n);
  const ROW = new Int32Array(n);
  let cachedLat = Number.NaN;
  const prepare = (latDeg: number) => {
    const c = Math.cos(latDeg * DEG);
    const s = Math.sin(latDeg * DEG);
    for (let p = 0; p < n; p++) {
      const x = GEO[p * 3]!;
      const y = GEO[p * 3 + 1]!;
      const z = GEO[p * 3 + 2]!;
      const lat = Math.asin(y * c + z * s);
      U[p] = (Math.atan2(x, -y * s + z * c) / (2 * Math.PI)) * texW; // in [-texW/2, texW/2]
      ROW[p] = Math.min(texH - 1, ((0.5 - lat / Math.PI) * texH) | 0) * texW;
    }
    cachedLat = latDeg;
  };

  return {
    pixels: n,
    render(out, tex, lonDeg, latDeg) {
      if (latDeg !== cachedLat) prepare(latDeg);
      // Shift in [texW, 2·texW): keeps U + shift positive, so `| 0` floors and `%` wraps.
      const turn = (((lonDeg * DEG) / (2 * Math.PI) + 0.5) % 1 + 1) % 1;
      const shift = turn * texW + texW;
      for (let p = 0; p < n; p++) {
        const t = (ROW[p]! + (((U[p]! + shift) | 0) % texW)) * 4;
        const o = OFF[p]!;
        const q = p * 4;
        const sh = LIT[q]!;
        out[o] = tex[t]! * sh + LIT[q + 1]!; // Uint8ClampedArray clamps to 255
        out[o + 1] = tex[t + 1]! * sh + LIT[q + 2]!;
        out[o + 2] = tex[t + 2]! * sh + LIT[q + 3]!;
        out[o + 3] = 255;
      }
    },
  };
}
