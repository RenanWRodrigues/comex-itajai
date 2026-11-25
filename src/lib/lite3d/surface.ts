/** 3D surface z = f(x, y) as a quad mesh coloured by value (e.g. stage × week lead time, month × country FOB). */
import { cameraProject, colorAt, hexToRgb, mix, rgba, type Vec3 } from './math';
import { createScene, HMAX, type SceneOptions, type ScenePoly } from './scene';
import type { Tip } from './dom';

/** `grid[j][i]`: row j (y category) × column i (x category). */
export type SurfaceGrid = readonly (readonly number[])[];

export type SurfaceQuad = { i: number; j: number; value: number; corners: [Vec3, Vec3, Vec3, Vec3] };

export type Surface3DOptions = SceneOptions & { tip?: (quad: SurfaceQuad) => Tip };

export type Surface3DHandle = {
  setData(grid: SurfaceGrid, max?: number): void;
  setSpin(on: boolean): void;
  zoom(factor: number): void;
  home(): void;
  destroy(): void;
};

/**
 * Builds the mesh: one quad between each 2×2 block of grid points, height = value / max × hmax, centred on the
 * origin (vertex (i, j) at X = i − (nx−1)/2, Z = j − (ny−1)/2). Quad value = mean of its four corners.
 */
export function surfaceQuads(grid: SurfaceGrid, max: number, hmax = HMAX): SurfaceQuad[] {
  const ny = grid.length;
  const nx = ny ? grid[0]!.length : 0;
  const hx = (nx - 1) / 2;
  const hz = (ny - 1) / 2;
  const v = (i: number, j: number) => grid[j]?.[i] ?? 0;
  const P = (i: number, j: number): Vec3 => [i - hx, max > 0 ? (v(i, j) / max) * hmax : 0, j - hz];
  const quads: SurfaceQuad[] = [];
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++)
      quads.push({
        i,
        j,
        value: (v(i, j) + v(i + 1, j) + v(i + 1, j + 1) + v(i, j + 1)) / 4,
        corners: [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)],
      });
  return quads;
}

export function createSurface3D(host: HTMLElement, opts: Surface3DOptions): Surface3DHandle | null {
  const stops = opts.theme.scale.map(hexToRgb);
  let quads: SurfaceQuad[] = [];
  let max = 1;

  const scene = createScene(host, opts, 'vertices', ({ ctx, cam }) => {
    const polys: ScenePoly[] = [];
    const depth = (q: SurfaceQuad) =>
      q.corners.reduce((s, c) => s + cameraProject(c[0], c[1], c[2], cam).z, 0) / 4;
    const sorted = quads.map((q) => ({ q, d: depth(q) })).sort((a, b) => b.d - a.d); // back to front
    for (const { q } of sorted) {
      const col = colorAt(stops, max > 0 ? q.value / max : 0);
      const pts = q.corners.map((c) => cameraProject(c[0], c[1], c[2], cam));
      ctx.fillStyle = rgba(col, 0.82);
      ctx.beginPath();
      pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = rgba(mix(col, [255, 255, 255], 0.45), 0.55);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      polys.push({ pts, tip: opts.tip?.(q) });
    }
    return polys;
  });
  if (!scene) return null;

  return {
    setData(grid, m) {
      max = m ?? Math.max(0, ...grid.flat());
      quads = surfaceQuads(grid, max);
      scene.request();
    },
    setSpin: scene.setSpin,
    zoom: scene.zoom,
    home: scene.home,
    destroy: scene.destroy,
  };
}
