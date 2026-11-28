// @vitest-environment jsdom
import 'vitest-canvas-mock';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFrameMeter, createLoop, isStaticMode, prefersReducedMotion } from './loop';
import { createSurface, fitCanvas, observeSize, pixelRatio, roundRect, showTip, localPoint } from './dom';
import { testTheme } from './testing/theme';
import { makeHost, useFrameClock } from './testing/host';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('loop', () => {
  it('lê o modo estático da URL', () => {
    expect(isStaticMode('?static=1')).toBe(true);
    expect(isStaticMode('?static=0&x=1')).toBe(false);
    expect(isStaticMode()).toBe(false);
  });

  it('respeita prefers-reduced-motion', () => {
    expect(prefersReducedMotion()).toBe(false); // jsdom has no matchMedia
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') }));
    expect(prefersReducedMotion()).toBe(true);
  });

  it('mede a média dos últimos quadros', () => {
    const m = createFrameMeter(3);
    expect(m.stats()).toEqual({ avgFrameMs: 0, frames: 0 });
    [10, 20, 30, 40].forEach((v) => m.add(v));
    expect(m.stats()).toEqual({ avgFrameMs: 30, frames: 3 });
  });

  it('anima enquanto o quadro pede e para quando destruído', () => {
    const clock = useFrameClock();
    const frame = vi.fn(() => true);
    const loop = createLoop(makeHost(), frame);
    loop.request();
    loop.request(); // only one frame scheduled at a time
    clock.frames(5);
    expect(frame.mock.calls.length).toBeGreaterThanOrEqual(4);
    loop.destroy();
    const n = frame.mock.calls.length;
    loop.request();
    clock.frames(5);
    expect(frame.mock.calls.length).toBe(n);
  });

  it('pausa com a aba oculta e fora da tela, e retoma ao voltar', () => {
    const clock = useFrameClock();
    let ioCb: (e: { isIntersecting: boolean }[]) => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof ioCb) {
          ioCb = cb;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const frame = vi.fn(() => true);
    const loop = createLoop(makeHost(), frame);
    ioCb([{ isIntersecting: false }]);
    loop.request();
    clock.frames(5);
    expect(frame).not.toHaveBeenCalled();
    ioCb([{ isIntersecting: true }]);
    clock.frames(2);
    expect(frame).toHaveBeenCalled();

    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    frame.mockClear();
    clock.frames(5);
    expect(frame).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    clock.frames(2);
    expect(frame).toHaveBeenCalled();
    loop.destroy();
    expect(disconnect).toHaveBeenCalled();
  });
});

describe('dom', () => {
  it('cria canvas e dica e remove os dois', () => {
    const host = makeHost();
    const s = createSurface(host, testTheme)!;
    expect(host.children).toHaveLength(2);
    s.remove();
    expect(host.children).toHaveLength(0);
  });

  it('mostra texto puro na dica (sem HTML) e vira para a esquerda perto da borda', () => {
    const host = makeHost(200, 100);
    const tip = document.createElement('div');
    Object.defineProperty(tip, 'offsetWidth', { value: 80 });
    Object.defineProperty(tip, 'offsetHeight', { value: 30 });
    showTip(tip, host, 150, 50, { title: '<img src=x onerror=alert(1)>', lines: ['a', 'b'] });
    expect(tip.querySelector('img')).toBeNull();
    expect(tip.textContent).toBe('<img src=x onerror=alert(1)>ab');
    expect(tip.style.left).toBe('56px');
    showTip(tip, host, 10, 10, { title: 't' });
    expect(tip.style.left).toBe('24px');
    expect(tip.style.top).toBe('4px');
    showTip(tip, host, 0, 0, null);
    expect(tip.style.opacity).toBe('0');
  });

  it('observa tamanho com ResizeObserver ou, sem ele, com resize da janela', () => {
    const cb = vi.fn();
    const stop = observeSize(makeHost(), cb);
    window.dispatchEvent(new Event('resize'));
    expect(cb).toHaveBeenCalledTimes(1);
    stop();
    window.dispatchEvent(new Event('resize'));
    expect(cb).toHaveBeenCalledTimes(1);

    let roCb = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(f: () => void) {
          roCb = f;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const stop2 = observeSize(makeHost(), cb);
    roCb();
    expect(cb).toHaveBeenCalledTimes(2);
    stop2();
    expect(disconnect).toHaveBeenCalled();
  });

  it('limita a densidade de pixels a 2 e dimensiona o canvas', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    expect(pixelRatio()).toBe(2);
    const host = makeHost(100, 50);
    const cv = document.createElement('canvas');
    expect(fitCanvas(host, cv, cv.getContext('2d')!)).toEqual({ W: 100, H: 50 });
    expect([cv.width, cv.height]).toEqual([200, 100]);
  });

  it('usa retângulo simples quando roundRect não existe', () => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const rect = vi.spyOn(ctx, 'rect');
    Object.defineProperty(ctx, 'roundRect', { value: undefined });
    roundRect(ctx, 0, 0, 10, 10, 2);
    expect(rect).toHaveBeenCalled();
  });

  it('converte o ponteiro para coordenadas do canvas', () => {
    const cv = document.createElement('canvas');
    vi.spyOn(cv, 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20 } as DOMRect);
    expect(localPoint(cv, { clientX: 15, clientY: 30 })).toEqual({ x: 5, y: 10 });
  });
});

describe('createLoop em modo estático', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('desenha mesmo fora da tela (screenshot de página inteira não rola)', () => {
    let ioCb: (e: { isIntersecting: boolean }[]) => void = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof ioCb) {
          ioCb = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    const clock = useFrameClock();
    const frame = vi.fn(() => false);
    const loop = createLoop(makeHost(), frame, { always: true });
    ioCb([{ isIntersecting: false }]);
    loop.request();
    clock.frames(2);
    expect(frame).toHaveBeenCalledTimes(1);
    loop.destroy();
  });
});
