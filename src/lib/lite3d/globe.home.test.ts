// @vitest-environment jsdom
import 'vitest-canvas-mock';
import { afterEach, expect, it, vi } from 'vitest';
import type { LonLat } from './math';
import { makeHost, pointer, useFrameClock } from './testing/host';
import { testTheme } from './testing/theme';

/** Every (lon, lat) the globe was rasterised at. */
const views: [number, number][] = [];
vi.mock('./raster', async (orig) => {
  const actual = await orig<typeof import('./raster')>();
  return {
    createGlobeRaster: (...args: Parameters<typeof actual.createGlobeRaster>) => {
      const r = actual.createGlobeRaster(...args);
      return {
        pixels: r.pixels,
        render: (out: Uint8ClampedArray, tex: Uint8ClampedArray, lon: number, lat: number) => {
          views.push([lon, lat]);
          r.render(out, tex, lon, lat);
        },
      };
    },
  };
});

const { createGlobe } = await import('./globe');

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

it('Centralizar pousa exatamente na vista inicial, mesmo depois de dar a volta no globo', { timeout: 20_000 }, () => {
  const clock = useFrameClock();
  const center: LonLat = [-48.66, -26.9];
  const host = makeHost(600, 400);
  const g = createGlobe(host, { theme: testTheme, center, reducedMotion: true })!;
  clock.frames(2);
  expect(views.at(-1)).toEqual(center);

  // Drag far enough to wrap past ±180° and tilt the latitude (≈ 1 px per 0.3°).
  const cv = host.querySelector('canvas')!;
  pointer(cv, 'pointerdown', 50, 200);
  for (let x = 60; x <= 590; x += 10) pointer(cv, 'pointermove', x, 260);
  pointer(cv, 'pointerup', 590, 260);
  clock.frames(2);
  expect(views.at(-1)).not.toEqual(center);

  g.home();
  clock.frames(70); // 900 ms ease
  expect(views.at(-1)).toEqual(center); // exact, not ±360° nor an ulp away
  g.destroy();
});
