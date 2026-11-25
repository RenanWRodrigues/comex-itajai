/**
 * Orthographic 3D globe drawn on a 2D canvas (ADR 0002): per-pixel lit raster at a fixed 400 px resolution,
 * great-circle routes with animated particles, radial columns, pulsing origin, collision-free labels.
 */
import {
  DEG,
  arcHeight,
  clamp,
  hexToRgb,
  mix,
  projectOrtho,
  rgba,
  shortestLon,
  slerpPath,
  type LonLat,
  type OrthoView,
  type Projected,
} from './math';
import { createLoop, prefersReducedMotion, type FrameStats } from './loop';
import { createSurface, fitCanvas, localPoint, observeSize, roundRect, showTip, type Tip } from './dom';
import { placeLabels } from './labels';
import { paintTexture, type CountryShape } from './world';
import type { Lite3DTheme } from './theme';

export type GlobeRoute = { path: readonly LonLat[]; color: string; width?: number; h?: number; period?: number };
export type GlobeBar = { id?: string; c: LonLat; h: number; color: string; label?: string; tip?: Tip };
export type GlobeOrigin = { c: LonLat; label: string; tip?: Tip };
export type GlobeData = { routes?: readonly GlobeRoute[]; bars?: readonly GlobeBar[]; origin?: GlobeOrigin | null };

export type GlobeOptions = {
  theme: Lite3DTheme;
  center?: LonLat;
  /** Country name (world-atlas `properties.name`) painted with the highlight colour. */
  highlight?: string;
  scale?: number;
  world?: readonly CountryShape[];
  /** Frozen time and rotation (screenshots, `?static=1`). */
  static?: boolean;
  reducedMotion?: boolean;
  onStats?: (s: FrameStats) => void;
  onBarClick?: (bar: GlobeBar) => void;
};

export type GlobeHandle = {
  setData(d: GlobeData): void;
  setSpin(on: boolean): void;
  zoom(factor: number): void;
  home(): void;
  setWorld(world: readonly CountryShape[]): void;
  destroy(): void;
};

/** Fixed internal raster size (skill motor-3d): cost doesn't grow with the canvas. */
export const RASTER = 400;
const TEX_W = 1024;
const TEX_H = 512;
const STATIC_T = 1200;
const SPIN_DEG_PER_MS = 0.006;
const RESUME_AFTER_MS = 4000;
const HIT_PX = 16;

type Route = { pts: LonLat[]; rgb: [number, number, number]; width: number; h: number; period: number; phase: number };
type Hit = { x: number; y: number; tip: Tip | undefined; bar?: GlobeBar };

/** Precomputed lighting for each pixel of the unit disc: [offset, x, y, z, shade, specular, rim]. */
function buildLighting(G: number): Float64Array {
  const L = [-0.45, 0.55, 0.7];
  const ln = Math.hypot(L[0]!, L[1]!, L[2]!);
  const [lx, ly, lz] = [L[0]! / ln, L[1]! / ln, L[2]! / ln];
  const out: number[] = [];
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const x = (i + 0.5 - G / 2) / (G / 2);
      const y = -(j + 0.5 - G / 2) / (G / 2);
      const r2 = x * x + y * y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1 - r2);
      const dif = Math.max(0, x * lx + y * ly + z * lz);
      const spec = Math.pow(Math.max(0, z * 0.2 + dif * 0.8), 24) * 0.35;
      out.push((j * G + i) * 4, x, y, z, 0.32 + 0.9 * dif, spec, Math.pow(1 - z, 2.2));
    }
  return Float64Array.from(out);
}

export function createGlobe(host: HTMLElement, opts: GlobeOptions): GlobeHandle | null {
  const surf = createSurface(host, opts.theme);
  if (!surf) return null;
  const { canvas: cv, ctx, tip } = surf;
  const theme = opts.theme;
  const reduce = opts.reducedMotion ?? prefersReducedMotion();
  const frozen = !!opts.static;
  const homeAt: LonLat = opts.center ? [opts.center[0], opts.center[1]] : [0, 10];

  const st = {
    lon: homeAt[0],
    lat: homeAt[1],
    zoom: 1,
    spin: !reduce && !frozen,
    still: 0,
    routes: [] as Route[],
    bars: [] as GlobeBar[],
    origin: null as GlobeOrigin | null,
    hits: [] as Hit[],
  };
  let W = 0;
  let H = 0;
  let R = 0;
  let cx = 0;
  let cy = 0;
  let last = 0;
  let dirty = true;
  let anim: { t0: number; a: LonLat; b: LonLat } | null = null;
  let drag: { x: number; y: number; lon: number; lat: number; moved: boolean } | null = null;

  /* texture */
  const tex = document.createElement('canvas');
  tex.width = TEX_W;
  tex.height = TEX_H;
  const tc = tex.getContext('2d')!;
  let texData: Uint8ClampedArray = new Uint8ClampedArray(TEX_W * TEX_H * 4);
  const paint = (world: readonly CountryShape[]) => {
    paintTexture(tc, world, { width: TEX_W, height: TEX_H, theme, ...(opts.highlight ? { highlight: opts.highlight } : {}) });
    texData = tc.getImageData(0, 0, TEX_W, TEX_H).data;
    dirty = true;
  };
  paint(opts.world ?? []);

  /* raster */
  const buf = document.createElement('canvas');
  buf.width = buf.height = RASTER;
  const bc = buf.getContext('2d')!;
  const img = bc.createImageData(RASTER, RASTER);
  const px = img.data;
  const pix = buildLighting(RASTER);
  const raster = () => {
    const c = Math.cos(st.lat * DEG);
    const s = Math.sin(st.lat * DEG);
    const l0 = st.lon * DEG;
    for (let k = 0; k < pix.length; k += 7) {
      const o = pix[k]!;
      const x = pix[k + 1]!;
      const y = pix[k + 2]!;
      const z = pix[k + 3]!;
      const sh = pix[k + 4]!;
      const sp = pix[k + 5]!;
      const rim = pix[k + 6]!;
      const y1 = y * c + z * s;
      const z1 = -y * s + z * c;
      const lat = Math.asin(y1);
      const lon = l0 + Math.atan2(x, z1);
      const tx = ((((lon / (2 * Math.PI) + 0.5) % 1) + 1) % 1) * TEX_W | 0;
      const ty = Math.min(TEX_H - 1, ((0.5 - lat / Math.PI) * TEX_H) | 0);
      const t = (ty * TEX_W + tx) * 4;
      px[o] = Math.min(255, texData[t]! * sh + 255 * sp + 60 * rim);
      px[o + 1] = Math.min(255, texData[t + 1]! * sh + 255 * sp + 110 * rim);
      px[o + 2] = Math.min(255, texData[t + 2]! * sh + 255 * sp + 255 * rim);
      px[o + 3] = 255;
    }
    bc.putImageData(img, 0, 0);
  };

  const view = (): OrthoView => ({ lon0: st.lon, lat0: st.lat, cx, cy, r: R });

  const size = () => {
    ({ W, H } = fitCanvas(host, cv, ctx));
    R = Math.min(W * 0.46, H * 0.44) * (opts.scale ?? 1) * st.zoom;
    cx = W / 2;
    cy = H / 2;
    dirty = true;
    loop.request();
  };

  const drawRoutes = (t: number, v: OrthoView) => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const r of st.routes) {
      const P: Projected[] = r.pts.map((p, i) => projectOrtho(p[0], p[1], arcHeight(i, r.pts.length, r.h), v));
      ctx.strokeStyle = rgba(r.rgb, 0.32);
      ctx.lineWidth = r.width;
      ctx.beginPath();
      let on = false;
      for (const p of P) {
        if (p.visible) {
          if (on) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
          on = true;
        } else on = false;
      }
      ctx.stroke();
      if (reduce) continue; // no particles with reduced motion
      const n = P.length;
      const trail = Math.max(6, (n * 0.14) | 0);
      for (let q = 0; q < 2; q++) {
        const head = (((t / 1000 / r.period + q / 2 + r.phase) % 1) * (n + trail)) | 0;
        for (let k = Math.max(1, head - trail); k < Math.min(n, head); k++) {
          const a = P[k - 1]!;
          const b = P[k]!;
          if (!a.visible || !b.visible) continue;
          const f = 1 - (head - k) / trail;
          ctx.strokeStyle = rgba(r.rgb, 0.15 + 0.85 * f);
          ctx.lineWidth = r.width + 2.5 * f;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };

  const drawBars = (v: OrthoView, hits: Hit[]) => {
    const items = st.bars
      .map((b) => ({ b, base: projectOrtho(b.c[0], b.c[1], 0, v), top: projectOrtho(b.c[0], b.c[1], b.h, v) }))
      .filter((it) => it.base.z >= 0.02)
      .sort((a, b) => a.base.z - b.base.z); // painter: far first
    ctx.font = `600 12px ${theme.font}`;
    for (const { b, base, top } of items) {
      const rgb = hexToRgb(b.color);
      const w = 7 + 4 * base.z;
      const g = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
      g.addColorStop(0, rgba(rgb, 0.35));
      g.addColorStop(1, rgba(rgb, 1));
      ctx.save();
      ctx.lineCap = 'butt';
      ctx.strokeStyle = g;
      ctx.lineWidth = w;
      ctx.shadowColor = rgba(rgb, 0.8);
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = rgba(mix(rgb, [255, 255, 255], 0.45), 1);
      ctx.beginPath();
      ctx.ellipse(top.x, top.y, w / 2, w / 4 + 0.5, Math.atan2(top.y - base.y, top.x - base.x) + Math.PI / 2, 0, Math.PI * 2);
      ctx.fill();
      hits.push({ x: top.x, y: top.y, tip: b.tip, bar: b });
    }
    // Labels: nearest columns win the space; none overlap or leave the canvas.
    const cands = items
      .filter((it) => it.b.label && it.base.z > 0.25)
      .reverse()
      .map((it) => {
        const tw = ctx.measureText(it.b.label!).width;
        return { label: it.b.label!, box: { x: it.top.x - tw / 2 - 7, y: Math.max(28, it.top.y) - 26, w: tw + 14, h: 19 } };
      });
    const placed = placeLabels(
      cands.map((c) => c.box),
      { w: W, h: H },
      2,
    );
    ctx.textAlign = 'center';
    placed.forEach((p, i) => {
      if (!p.shown) return;
      ctx.fillStyle = theme.labelBg;
      roundRect(ctx, p.x, p.y, p.w, p.h, 6);
      ctx.fill();
      ctx.fillStyle = theme.ink;
      ctx.fillText(cands[i]!.label, p.x + p.w / 2, p.y + 13.5);
    });
  };

  const drawOrigin = (t: number, v: OrthoView, hits: Hit[]) => {
    const origin = st.origin;
    if (!origin) return;
    const o = projectOrtho(origin.c[0], origin.c[1], 0, v);
    if (o.z <= 0) return;
    const rgb = hexToRgb(theme.origin);
    const ph = reduce || frozen ? 0.5 : (t / 1400) % 1;
    ctx.strokeStyle = rgba(rgb, 0.9 * (1 - ph));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(o.x, o.y, 6 + 18 * ph, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = theme.origin;
    ctx.shadowColor = theme.origin;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(o.x, o.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = `800 14px ${theme.font}`;
    ctx.textAlign = 'left';
    const tw = ctx.measureText(origin.label).width;
    ctx.fillStyle = rgba(rgb, 0.28);
    roundRect(ctx, o.x + 10, o.y - 11, tw + 14, 22, 6);
    ctx.fill();
    ctx.fillStyle = theme.ink;
    ctx.fillText(origin.label, o.x + 17, o.y + 5);
    hits.push({ x: o.x, y: o.y, tip: origin.tip });
  };

  const draw = (t: number) => {
    ctx.clearRect(0, 0, W, H);
    if (R <= 0) return;
    const v = view();
    const atm = hexToRgb(theme.atmosphere);
    const ag = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.22);
    ag.addColorStop(0, rgba(atm, 0.55));
    ag.addColorStop(0.35, rgba(atm, 0.18));
    ag.addColorStop(1, rgba(atm, 0));
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.22, 0, Math.PI * 2);
    ctx.fill();
    if (dirty) {
      raster();
      dirty = false;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(buf, cx - R, cy - R, 2 * R, 2 * R);
    ctx.restore();
    ctx.strokeStyle = theme.rim;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    const hits: Hit[] = [];
    drawRoutes(t, v);
    drawBars(v, hits);
    drawOrigin(t, v, hits);
    st.hits = hits;
  };

  const frame = (now: number) => {
    const t = frozen ? STATIC_T : now;
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    if (anim) {
      const k = Math.min(1, (now - anim.t0) / 900);
      const e = 1 - Math.pow(1 - k, 3);
      st.lon = anim.a[0] + (anim.b[0] - anim.a[0]) * e;
      st.lat = anim.a[1] + (anim.b[1] - anim.a[1]) * e;
      dirty = true;
      if (k >= 1) anim = null;
    } else if (st.spin && !drag && now - st.still > RESUME_AFTER_MS) {
      st.lon -= dt * SPIN_DEG_PER_MS;
      dirty = true;
    }
    draw(t);
    if (frozen) return !!anim;
    // Keep animating while something moves; with reduced motion and no spin, draw only on demand.
    return st.spin || !!anim || !!drag || !reduce;
  };

  const loop = createLoop(host, frame, opts.onStats ? { onStats: opts.onStats } : {});

  const hitAt = (x: number, y: number) =>
    st.hits
      .map((h) => ({ h, d: Math.hypot(h.x - x, h.y - y) }))
      .filter((o) => o.d < HIT_PX)
      .sort((a, b) => a.d - b.d)[0]?.h;

  const onDown = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY, lon: st.lon, lat: st.lat, moved: false };
    cv.setPointerCapture?.(e.pointerId);
    cv.style.cursor = 'grabbing';
    anim = null;
    loop.request();
  };
  const onMove = (e: PointerEvent) => {
    const { x, y } = localPoint(cv, e);
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      st.lon = drag.lon - (dx * 0.35) / st.zoom;
      st.lat = clamp(drag.lat + (dy * 0.35) / st.zoom, -75, 75);
      st.still = performance.now();
      dirty = true;
      showTip(tip, host, 0, 0, null);
      loop.request();
      return;
    }
    showTip(tip, host, x, y, hitAt(x, y)?.tip);
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    const wasClick = !drag.moved;
    drag = null;
    cv.style.cursor = 'grab';
    st.still = performance.now();
    if (wasClick && opts.onBarClick) {
      const { x, y } = localPoint(cv, e);
      const bar = hitAt(x, y)?.bar;
      if (bar) opts.onBarClick(bar);
    }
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
    setData(d) {
      st.routes = (d.routes ?? []).map((r, i) => ({
        pts: slerpPath(r.path),
        rgb: hexToRgb(r.color),
        width: r.width ?? 1.5,
        h: r.h ?? 0.05,
        period: r.period ?? 4,
        phase: (i * 0.37) % 1,
      }));
      st.bars = [...(d.bars ?? [])];
      st.origin = d.origin ?? null;
      loop.request();
    },
    setSpin(on) {
      st.spin = on && !frozen;
      st.still = 0;
      loop.request();
    },
    zoom(factor) {
      st.zoom = clamp(st.zoom * factor, 0.7, 2);
      size();
    },
    home() {
      anim = { t0: performance.now(), a: [st.lon, st.lat], b: [shortestLon(st.lon, homeAt[0]), homeAt[1]] };
      st.zoom = 1;
      size();
    },
    setWorld(world) {
      paint(world);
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
