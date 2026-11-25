/** Canvas + tooltip scaffolding shared by the 3D charts. */
import type { Lite3DTheme } from './theme';

/** Tooltip content. Rendered with textContent (never HTML), so data can't inject markup. */
export type Tip = { title: string; lines?: readonly string[] };

export type Surface = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tip: HTMLDivElement;
  remove(): void;
};

/** Creates the canvas and tooltip inside `host`. Returns null when the browser has no 2D canvas. */
export function createSurface(host: HTMLElement, theme: Lite3DTheme): Surface | null {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;display:block';
  const tip = document.createElement('div');
  tip.setAttribute('aria-hidden', 'true'); // the same values are in the table next to the chart
  tip.style.cssText =
    `position:absolute;pointer-events:none;background:${theme.tipBg};border:1px solid ${theme.tipBorder};` +
    `border-radius:10px;padding:7px 10px;font:13px/1.4 ${theme.font};color:${theme.ink};opacity:0;` +
    'transition:opacity .12s;z-index:3;white-space:nowrap';
  host.append(canvas, tip);
  return {
    canvas,
    ctx,
    tip,
    remove() {
      canvas.remove();
      tip.remove();
    },
  };
}

/** Shows `content` near (x, y) inside the host, flipping left when it would overflow; hides it when null. */
export function showTip(tipEl: HTMLDivElement, host: HTMLElement, x: number, y: number, content: Tip | null | undefined) {
  if (!content) {
    tipEl.style.opacity = '0';
    return;
  }
  tipEl.replaceChildren();
  const b = document.createElement('b');
  b.textContent = content.title;
  tipEl.append(b);
  for (const line of content.lines ?? []) tipEl.append(document.createElement('br'), line);
  tipEl.style.opacity = '1';
  const w = tipEl.offsetWidth;
  const h = tipEl.offsetHeight;
  const W = host.clientWidth;
  tipEl.style.left = `${x + 14 + w > W ? Math.max(0, x - w - 14) : x + 14}px`;
  tipEl.style.top = `${Math.max(4, y - h - 8)}px`;
}

/** Calls `cb` whenever the host is resized (ResizeObserver, falling back to window resize). */
export function observeSize(host: HTMLElement, cb: () => void): () => void {
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => cb());
    ro.observe(host);
    return () => ro.disconnect();
  }
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
}

/** Device pixel ratio capped at 2 (skill motor-3d). */
export const pixelRatio = () => Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);

/** Sizes the canvas backing store for the host and returns its CSS size. */
export function fitCanvas(host: HTMLElement, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const dpr = pixelRatio();
  const W = host.clientWidth;
  const H = host.clientHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { W, H };
}

/** Rounded rectangle path with a plain-rect fallback for older canvases. */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** Pointer position relative to the canvas. */
export function localPoint(canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
