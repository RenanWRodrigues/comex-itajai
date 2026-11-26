// @vitest-environment jsdom
import 'vitest-canvas-mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGlobe, type GlobeData } from './globe';
import { projectOrtho, type LonLat } from './math';
import { testTheme } from './testing/theme';
import { makeHost, pointer, useFrameClock } from './testing/host';

const CENTER: LonLat = [-30, -8];
const W = 600;
const H = 400;
const R = Math.min(W * 0.46, H * 0.44);
const at = (lon: number, lat: number, h = 0) => projectOrtho(lon, lat, h, { lon0: CENTER[0], lat0: CENTER[1], cx: W / 2, cy: H / 2, r: R });

const data: GlobeData = {
  routes: [{ path: [[-48.66, -26.9], [-30, -36], [18.5, -36.5]], color: '#22D3EE', width: 2 }],
  // A column exactly under the view centre: its top projects to the middle of the canvas.
  bars: [
    { id: 'C', c: CENTER, h: 0.2, color: '#8B5CF6', label: 'Centro', tip: { title: 'Centro', lines: ['10 TEUs'] } },
    { id: 'X', c: [121.5, 31.2], h: 0.2, color: '#EC4899', label: 'Xangai' },
  ],
  origin: { c: [-48.66, -26.9], label: 'Itajaí', tip: { title: 'Itajaí' } },
};

/** Tests that rasterise hundreds of 400×400 frames: slow under a loaded parallel run or coverage. */
const HEAVY = { timeout: 20_000 };

let clock: ReturnType<typeof useFrameClock>;
beforeEach(() => {
  clock = useFrameClock();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** putImageData on the internal raster = the globe was re-rasterised (its rotation changed). */
function spyRaster() {
  return vi.spyOn(CanvasRenderingContext2D.prototype, 'putImageData');
}

describe('createGlobe', () => {
  it('devolve null quando o navegador não tem canvas 2D', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null);
    expect(createGlobe(makeHost(), { theme: testTheme })).toBeNull();
  });

  it('cria canvas e tooltip no host e desenha o globo', () => {
    const host = makeHost(W, H);
    const draw = vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage');
    const g = createGlobe(host, { theme: testTheme, center: CENTER, static: true })!;
    clock.frames(2);
    expect(host.querySelector('canvas')).not.toBeNull();
    expect(host.querySelector('div[aria-hidden="true"]')).not.toBeNull();
    expect(draw).toHaveBeenCalled();
    g.destroy();
    expect(host.querySelector('canvas')).toBeNull();
  });

  it('desenha rotas, colunas com rótulo e a origem', () => {
    const host = makeHost(W, H);
    const text = vi.spyOn(CanvasRenderingContext2D.prototype, 'fillText');
    const g = createGlobe(host, { theme: testTheme, center: CENTER, reducedMotion: true })!;
    g.setData(data);
    clock.frames(2);
    const labels = text.mock.calls.map((c) => c[0]);
    expect(labels).toContain('Itajaí');
    expect(labels).toContain('Centro');
    expect(labels).not.toContain('Xangai'); // other side of the planet
    g.destroy();
  });

  it('gira sozinho e para quando pausado', HEAVY, () => {
    const host = makeHost(W, H);
    const raster = spyRaster();
    const g = createGlobe(host, { theme: testTheme, center: CENTER, reducedMotion: false })!;
    g.setSpin(true);
    clock.frames(300); // > 4 s: spin resumes after the initial "still" window
    const spinning = raster.mock.calls.length;
    expect(spinning).toBeGreaterThan(5);
    g.setSpin(false);
    clock.frames(2);
    const paused = raster.mock.calls.length;
    clock.frames(60);
    expect(raster.mock.calls.length).toBe(paused);
    g.destroy();
  });

  it('no modo estático desenha e para o laço', () => {
    const host = makeHost(W, H);
    const onStats = vi.fn();
    const g = createGlobe(host, { theme: testTheme, center: CENTER, static: true, onStats })!;
    g.setSpin(true); // ignored in static mode
    clock.frames(30);
    const n = onStats.mock.calls.length;
    clock.frames(30);
    expect(onStats.mock.calls.length).toBe(n);
    expect(onStats.mock.lastCall?.[0]).toMatchObject({ frames: n });
    g.destroy();
  });

  it('com movimento reduzido e sem giro, só redesenha quando pedido', () => {
    const host = makeHost(W, H);
    const onStats = vi.fn();
    const g = createGlobe(host, { theme: testTheme, center: CENTER, reducedMotion: true, onStats })!;
    clock.frames(10);
    const n = onStats.mock.calls.length;
    clock.frames(30);
    expect(onStats.mock.calls.length).toBe(n);
    g.setData(data);
    clock.frames(2);
    expect(onStats.mock.calls.length).toBeGreaterThan(n);
    g.destroy();
  });

  it('arrastar gira o globo e esconde a dica', () => {
    const host = makeHost(W, H);
    const raster = spyRaster();
    const g = createGlobe(host, { theme: testTheme, center: CENTER, reducedMotion: true })!;
    clock.frames(2);
    const before = raster.mock.calls.length;
    const cv = host.querySelector('canvas')!;
    pointer(cv, 'pointerdown', 300, 200);
    pointer(cv, 'pointermove', 340, 220);
    clock.frames(2);
    pointer(cv, 'pointerup', 340, 220);
    clock.frames(2);
    expect(raster.mock.calls.length).toBeGreaterThan(before);
    expect(cv.style.cursor).toBe('grab');
    g.destroy();
  });

  it('mostra a dica ao passar sobre uma coluna e esconde ao sair', () => {
    const host = makeHost(W, H);
    const g = createGlobe(host, { theme: testTheme, center: CENTER, reducedMotion: true })!;
    g.setData(data);
    clock.frames(2);
    const top = at(CENTER[0], CENTER[1], 0.2);
    const cv = host.querySelector('canvas')!;
    const tip = host.querySelector<HTMLDivElement>('div[aria-hidden="true"]')!;
    pointer(cv, 'pointermove', top.x, top.y);
    expect(tip.style.opacity).toBe('1');
    expect(tip.textContent).toBe('Centro10 TEUs');
    pointer(cv, 'pointermove', 5, 5);
    expect(tip.style.opacity).toBe('0');
    pointer(cv, 'pointermove', top.x, top.y);
    cv.dispatchEvent(new MouseEvent('pointerleave'));
    expect(tip.style.opacity).toBe('0');
    g.destroy();
  });

  it('clique sem arrastar numa coluna avisa qual foi', () => {
    const host = makeHost(W, H);
    const onBarClick = vi.fn();
    const g = createGlobe(host, { theme: testTheme, center: CENTER, reducedMotion: true, onBarClick })!;
    g.setData(data);
    clock.frames(2);
    const top = at(CENTER[0], CENTER[1], 0.2);
    const cv = host.querySelector('canvas')!;
    pointer(cv, 'pointerdown', top.x, top.y);
    pointer(cv, 'pointerup', top.x, top.y);
    expect(onBarClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'C' }));
    // A drag is not a click.
    pointer(cv, 'pointerdown', top.x, top.y);
    pointer(cv, 'pointermove', top.x + 30, top.y);
    pointer(cv, 'pointerup', top.x + 30, top.y);
    expect(onBarClick).toHaveBeenCalledTimes(1);
    pointer(cv, 'pointerup', 0, 0); // stray up without down is ignored
    g.destroy();
  });

  it('aproxima, afasta com limites e volta ao centro animado', HEAVY, () => {
    const host = makeHost(W, H);
    const arc = vi.spyOn(CanvasRenderingContext2D.prototype, 'arc');
    const g = createGlobe(host, { theme: testTheme, center: CENTER, reducedMotion: true })!;
    const radius = () => {
      arc.mockClear();
      clock.frames(2);
      return Math.max(...arc.mock.calls.map((c) => c[2] as number));
    };
    const r0 = radius();
    g.zoom(10);
    expect(radius()).toBeCloseTo(r0 * 2, 5); // clamped at 2×
    g.zoom(0.01);
    expect(radius()).toBeCloseTo(r0 * 0.7, 5); // clamped at 0.7×
    const cv = host.querySelector('canvas')!;
    pointer(cv, 'pointerdown', 300, 200);
    pointer(cv, 'pointermove', 500, 200);
    pointer(cv, 'pointerup', 500, 200);
    g.home();
    clock.frames(70); // 900 ms ease, then the loop idles (no spin, reduced motion)
    g.setData({}); // ask for one more frame to measure
    expect(radius()).toBeCloseTo(r0, 5);
    g.destroy();
  });

  it('troca o mapa e aceita dados vazios', () => {
    const host = makeHost(W, H);
    const g = createGlobe(host, { theme: testTheme, highlight: 'Brazil', scale: 0.9 })!;
    g.setWorld([{ name: 'Brazil', rings: [[[-50, -10], [-40, -10], [-40, -20]]] }]);
    g.setData({});
    clock.frames(3);
    g.destroy();
  });

  it('não desenha nada com host de tamanho zero', () => {
    const host = makeHost(0, 0);
    const draw = vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage');
    const g = createGlobe(host, { theme: testTheme, static: true })!;
    clock.frames(2);
    expect(draw).not.toHaveBeenCalled();
    g.destroy();
  });
});
