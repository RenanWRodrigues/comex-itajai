/**
 * Shared perspective scene for Bars3D and Surface3D: camera (yaw/pitch), stable framing for any rotation,
 * floor grid, axis labels on the side nearest the camera, drag to rotate, spin, zoom and reset.
 */
import { cameraProject, clamp, pointInPolygon, type Camera } from './math';
import { placeLabels } from './labels';
import { createLoop, prefersReducedMotion, type FrameStats } from './loop';
import { createSurface, fitCanvas, localPoint, observeSize, showTip, type Tip } from './dom';
import type { Lite3DTheme } from './theme';

export type SceneOptions = {
  theme: Lite3DTheme;
  /** Category labels along X (columns) and Z (rows). */
  x: readonly string[];
  y: readonly string[];
  static?: boolean;
  reducedMotion?: boolean;
  onStats?: (s: FrameStats) => void;
};

/** `cells`: categories sit in the middle of grid cells (bars). `vertices`: on grid lines (surface). */
export type SceneLayout = 'cells' | 'vertices';

export type ScenePoly = { pts: { x: number; y: number }[]; tip?: Tip | undefined };

export type SceneFrame = {
  ctx: CanvasRenderingContext2D;
  cam: Camera;
  /** Half extents of the floor in world units. */
  hx: number;
  hz: number;
  /** World X / Z of category i / j. */
  xAt(i: number): number;
  zAt(j: number): number;
};

export type SceneHandle = {
  request(): void;
  setSpin(on: boolean): void;
  zoom(factor: number): void;
  home(): void;
  destroy(): void;
};

export const HMAX = 3.4;
export const DIST = 14;
const HOME = { yaw: -0.65, pitch: 0.5 };
const RESUME_AFTER_MS = 4000;

/** Scale and vertical centre that keep the whole scene inside W×H at any yaw (radius-based bound). */
export function fitScene(W: number, H: number, hx: number, hz: number, pitch: number) {
  const r = Math.hypot(hx + 0.9, hz + 0.9);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const S = Math.max(0, Math.min((W - 16) / (2 * r * 1.04), (H - 20) / ((HMAX * cp + 2 * r * sp) * 1.06)));
  return { S, CY: H / 2 + ((HMAX * cp) / 2) * S };
}

export function createScene(
  host: HTMLElement,
  opts: SceneOptions,
  layout: SceneLayout,
  drawContent: (f: SceneFrame) => ScenePoly[],
): SceneHandle | null {
  const surf = createSurface(host, opts.theme);
  if (!surf) return null;
  const { canvas: cv, ctx, tip } = surf;
  const theme = opts.theme;
  const reduce = opts.reducedMotion ?? prefersReducedMotion();
  const frozen = !!opts.static;

  const nx = opts.x.length;
  const ny = opts.y.length;
  const hx = layout === 'cells' ? nx / 2 : Math.max(0, nx - 1) / 2;
  const hz = layout === 'cells' ? ny / 2 : Math.max(0, ny - 1) / 2;
  const xAt = (i: number) => (layout === 'cells' ? i - hx + 0.5 : i - hx);
  const zAt = (j: number) => (layout === 'cells' ? j - hz + 0.5 : j - hz);

  const st = { ...HOME, zoom: 1, spin: !reduce && !frozen, still: 0 };
  let W = 0;
  let H = 0;
  let S = 0;
  let CY = 0;
  let last = 0;
  let polys: ScenePoly[] = [];
  let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;

  const cam = (): Camera => ({ yaw: st.yaw, pitch: st.pitch, scale: S * st.zoom, cx: W / 2, cy: CY, dist: DIST });
  const refit = () => ({ S, CY } = fitScene(W, H, hx, hz, st.pitch));

  const drawFloor = (c: Camera) => {
    const P = (X: number, Z: number) => cameraProject(X, 0, Z, c);
    const fl = [P(-hx, -hz), P(hx, -hz), P(hx, hz), P(-hx, hz)];
    ctx.fillStyle = theme.floor;
    ctx.beginPath();
    fl.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.fill();
    ctx.strokeStyle = theme.floorGrid;
    ctx.lineWidth = 1;
    const cols = layout === 'cells' ? nx : nx - 1;
    const rows = layout === 'cells' ? ny : ny - 1;
    for (let i = 0; i <= cols; i++) {
      const a = P(i - hx, -hz);
      const b = P(i - hx, hz);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let j = 0; j <= rows; j++) {
      const a = P(-hx, j - hz);
      const b = P(hx, j - hz);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  };

  const drawAxes = (c: Camera) => {
    ctx.font = `500 11px ${theme.font}`;
    ctx.textAlign = 'center';
    // Labels go on the floor edges nearest the camera (smaller depth).
    const zSide = cameraProject(0, 0, hz, c).z < cameraProject(0, 0, -hz, c).z ? hz : -hz;
    const xSide = cameraProject(hx, 0, 0, c).z < cameraProject(-hx, 0, 0, c).z ? hx : -hx;
    const cands = [
      ...opts.x.map((text, i) => ({ text, p: cameraProject(xAt(i), 0, zSide + Math.sign(zSide || 1) * 0.6, c) })),
      ...opts.y.map((text, j) => ({ text, p: cameraProject(xSide + Math.sign(xSide || 1) * 0.6, 0, zAt(j), c) })),
    ].map(({ text, p }) => {
      const w = ctx.measureText(text).width + 8;
      return { text, box: { x: p.x - w / 2, y: p.y - 8, w, h: 16 } };
    });
    // Axis labels follow the same rule as the globe's: never overlapping, never outside the canvas.
    placeLabels(
      cands.map((k) => k.box),
      { w: W, h: H },
      2,
    ).forEach((b, k) => {
      if (!b.shown) return;
      ctx.fillStyle = theme.labelBg;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = theme.mut;
      ctx.fillText(cands[k]!.text, b.x + b.w / 2, b.y + 12);
    });
  };

  const frame = (now: number) => {
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    if (st.spin && !drag && now - st.still > RESUME_AFTER_MS) st.yaw += dt * 0.00025;
    ctx.clearRect(0, 0, W, H);
    if (S > 0) {
      const c = cam();
      drawFloor(c);
      polys = drawContent({ ctx, cam: c, hx, hz, xAt, zAt });
      drawAxes(c);
    }
    return !frozen && (st.spin || !!drag);
  };
  const loop = createLoop(host, frame, { ...(opts.onStats ? { onStats: opts.onStats } : {}), always: frozen });

  const size = () => {
    ({ W, H } = fitCanvas(host, cv, ctx));
    refit();
    loop.request();
  };

  const onDown = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY, yaw: st.yaw, pitch: st.pitch };
    cv.setPointerCapture?.(e.pointerId);
    cv.style.cursor = 'grabbing';
    loop.request();
  };
  const onMove = (e: PointerEvent) => {
    if (drag) {
      st.yaw = drag.yaw - (e.clientX - drag.x) * 0.008;
      st.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.006, 0.12, 1.2);
      refit();
      st.still = performance.now();
      showTip(tip, host, 0, 0, null);
      loop.request();
      return;
    }
    const { x, y } = localPoint(cv, e);
    let hit: ScenePoly | undefined;
    for (let k = polys.length - 1; k >= 0 && !hit; k--) if (pointInPolygon(polys[k]!.pts, x, y)) hit = polys[k];
    showTip(tip, host, x, y, hit?.tip);
  };
  const onUp = () => {
    if (!drag) return;
    drag = null;
    cv.style.cursor = 'grab';
    st.still = performance.now();
    loop.request();
  };
  const onLeave = () => showTip(tip, host, 0, 0, null);
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', onUp);
  cv.addEventListener('pointerleave', onLeave);
  const unobserve = observeSize(host, size);
  size();

  return {
    request: () => loop.request(),
    setSpin(on) {
      st.spin = on && !frozen;
      st.still = 0;
      loop.request();
    },
    zoom(factor) {
      st.zoom = clamp(st.zoom * factor, 0.6, 2);
      loop.request();
    },
    home() {
      Object.assign(st, HOME, { zoom: 1 });
      refit();
      loop.request();
    },
    destroy() {
      loop.destroy();
      unobserve();
      cv.removeEventListener('pointerdown', onDown);
      cv.removeEventListener('pointermove', onMove);
      cv.removeEventListener('pointerup', onUp);
      cv.removeEventListener('pointercancel', onUp);
      cv.removeEventListener('pointerleave', onLeave);
      surf.remove();
    },
  };
}
