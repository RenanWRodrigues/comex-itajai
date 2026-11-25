import { vi } from 'vitest';

/** A host element with a real-looking size (jsdom reports 0×0 by default). */
export function makeHost(w = 600, h = 400): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: w });
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: h });
  document.body.append(el);
  return el;
}

/** Fake clock that also drives requestAnimationFrame (~16 ms per frame). */
export function useFrameClock() {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date', 'setTimeout'] });
  return { frames: (n: number) => vi.advanceTimersByTime(16 * n) };
}

export function pointer(target: EventTarget, type: string, x: number, y: number) {
  target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
}
