/** Animation loop shared by the 3D charts: pauses off-screen and in hidden tabs, and reports frame cost. */

export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `?static=1` freezes time and rotation so screenshots are reproducible. */
export const isStaticMode = (search: string = typeof location === 'undefined' ? '' : location.search): boolean =>
  new URLSearchParams(search).get('static') === '1';

export type FrameStats = { avgFrameMs: number; frames: number };

/** Rolling window of draw durations (ms). */
export function createFrameMeter(window = 120) {
  const samples: number[] = [];
  return {
    add(ms: number) {
      samples.push(ms);
      if (samples.length > window) samples.shift();
    },
    stats(): FrameStats {
      const n = samples.length;
      return { avgFrameMs: n ? samples.reduce((a, b) => a + b, 0) / n : 0, frames: n };
    },
  };
}

export type Loop = {
  /** Ask for a frame (no-op if one is already scheduled, the host is off-screen or the tab is hidden). */
  request(): void;
  destroy(): void;
};

/**
 * `frame(t)` draws one frame and returns true to keep animating. Draw time is measured and passed to onStats.
 */
export function createLoop(
  host: Element,
  frame: (t: number) => boolean,
  opts: { onStats?: (s: FrameStats) => void; /** Draw even off screen (static mode: a full-page screenshot never scrolls). */ always?: boolean } = {},
): Loop {
  let visible = true;
  const always = !!opts.always;
  let raf = 0;
  let destroyed = false;
  const meter = createFrameMeter();

  const tick = (t: number) => {
    raf = 0;
    if (destroyed || (!always && (!visible || document.hidden))) return;
    const t0 = performance.now();
    const more = frame(t);
    meter.add(performance.now() - t0);
    opts.onStats?.(meter.stats());
    if (more) request();
  };
  const request = () => {
    if (!raf && !destroyed) raf = requestAnimationFrame(tick);
  };

  const io =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          visible = always || entries.some((e) => e.isIntersecting);
          if (visible) request();
        });
  io?.observe(host);
  document.addEventListener('visibilitychange', request);

  return {
    request,
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      io?.disconnect();
      document.removeEventListener('visibilitychange', request);
    },
  };
}
