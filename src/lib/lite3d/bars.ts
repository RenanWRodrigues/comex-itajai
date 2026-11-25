/** 3D bars on a category × category grid (e.g. carrier × month demurrage), drawn with the painter's algorithm. */
import { cameraProject, colorAt, faceVisible, hexToRgb, mix, rgba, type Vec3 } from './math';
import { createScene, HMAX, type SceneOptions, type ScenePoly } from './scene';
import type { Tip } from './dom';

/** One bar: column index i (x), row index j (y) and its value. */
export type BarCell = { i: number; j: number; v: number };

export type Bars3DOptions = SceneOptions & { tip?: (cell: BarCell) => Tip };

export type Bars3DHandle = {
  setData(cells: readonly BarCell[], max?: number): void;
  setSpin(on: boolean): void;
  zoom(factor: number): void;
  home(): void;
  destroy(): void;
};

const HALF = 0.3; // bar half-width in grid units
const LIGHT: Vec3 = [-0.4, 0.8, -0.45];

/** Top + four sides; normals in world space. */
export function barFaces(h: number): { n: Vec3; p: Vec3[] }[] {
  const w = HALF;
  return [
    { n: [0, 1, 0], p: [[-w, h, -w], [w, h, -w], [w, h, w], [-w, h, w]] },
    { n: [0, 0, -1], p: [[-w, 0, -w], [w, 0, -w], [w, h, -w], [-w, h, -w]] },
    { n: [0, 0, 1], p: [[-w, 0, w], [w, 0, w], [w, h, w], [-w, h, w]] },
    { n: [-1, 0, 0], p: [[-w, 0, -w], [-w, 0, w], [-w, h, w], [-w, h, -w]] },
    { n: [1, 0, 0], p: [[w, 0, -w], [w, 0, w], [w, h, w], [w, h, -w]] },
  ];
}

/** Lambert-ish shade factor for a face normal (0.45 ambient + 0.55 diffuse). */
export const faceShade = (n: Vec3) => 0.45 + 0.55 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);

export function createBars3D(host: HTMLElement, opts: Bars3DOptions): Bars3DHandle | null {
  const stops = opts.theme.scale.map(hexToRgb);
  const base = hexToRgb(opts.theme.base);
  let cells: readonly BarCell[] = [];
  let max = 1;

  const scene = createScene(host, opts, 'cells', ({ ctx, cam, xAt, zAt }) => {
    const polys: ScenePoly[] = [];
    const items = cells
      .map((c) => ({ c, X: xAt(c.i), Z: zAt(c.j), d: cameraProject(xAt(c.i), 0, zAt(c.j), cam).z }))
      .sort((a, b) => b.d - a.d); // far first
    for (const b of items) {
      const t = max > 0 ? b.c.v / max : 0;
      const h = Math.max(0.02, t * HMAX);
      const col = colorAt(stops, t);
      for (const f of barFaces(h)) {
        const center: Vec3 = [b.X + f.n[0] * HALF, f.n[1] ? h : h / 2, b.Z + f.n[2] * HALF];
        if (!faceVisible(f.n, center, cam)) continue;
        const pts = f.p.map((q) => cameraProject(b.X + q[0], q[1], b.Z + q[2], cam));
        ctx.fillStyle = rgba(mix(base, col, faceShade(f.n)), 0.96);
        ctx.beginPath();
        pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgba(mix(col, [255, 255, 255], 0.3), f.n[1] ? 0.9 : 0.35);
        ctx.lineWidth = 0.8;
        ctx.stroke();
        polys.push({ pts, tip: opts.tip?.(b.c) });
      }
    }
    return polys;
  });
  if (!scene) return null;

  return {
    setData(next, m) {
      cells = next;
      max = m ?? Math.max(0, ...next.map((c) => c.v));
      scene.request();
    },
    setSpin: scene.setSpin,
    zoom: scene.zoom,
    home: scene.home,
    destroy: scene.destroy,
  };
}
