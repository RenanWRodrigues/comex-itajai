// @vitest-environment jsdom
import 'vitest-canvas-mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createBars3D, barFaces, faceShade } from './bars';
import { createSurface3D, surfaceQuads } from './surface';
import { fitScene, HMAX, DIST } from './scene';
import { cameraProject } from './math';
import { testTheme } from './testing/theme';
import { makeHost, pointer, useFrameClock } from './testing/host';

const W = 600;
const H = 400;
const axes = { x: ['A', 'B'], y: ['jun', 'jul', 'ago'] };

let clock: ReturnType<typeof useFrameClock>;
beforeEach(() => {
  clock = useFrameClock();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('fitScene', () => {
  it('enquadra piso e topo das barras em qualquer rotação', () => {
    fc.assert(
      fc.property(fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }), fc.double({ min: 0.12, max: 1.2, noNaN: true }), (yaw, pitch) => {
        const hx = 3;
        const hz = 3;
        const { S, CY } = fitScene(W, H, hx, hz, pitch);
        const cam = { yaw, pitch, scale: S, cx: W / 2, cy: CY, dist: DIST };
        const pts = [-hx, hx].flatMap((x) => [-hz, hz].flatMap((z) => [0, HMAX].map((y) => cameraProject(x, y, z, cam))));
        return pts.every((p) => p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H);
      }),
    );
  });

  it('não gera escala negativa em área minúscula', () => {
    expect(fitScene(5, 5, 3, 3, 0.5).S).toBe(0);
  });
});

describe('barras: geometria', () => {
  it('tem topo e quatro lados com normais unitárias', () => {
    const faces = barFaces(2);
    expect(faces).toHaveLength(5);
    faces.forEach((f) => expect(Math.hypot(...f.n)).toBe(1));
    expect(faces[0]!.p.every((p) => p[1] === 2)).toBe(true);
  });

  it('ilumina o topo mais que a face oposta à luz', () => {
    expect(faceShade([0, 1, 0])).toBeGreaterThan(faceShade([1, 0, 0]));
    expect(faceShade([1, 0, 0])).toBeCloseTo(0.45, 5);
  });
});

describe('createBars3D', () => {
  it('devolve null sem canvas 2D', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null);
    expect(createBars3D(makeHost(), { theme: testTheme, ...axes })).toBeNull();
  });

  it('desenha faces e rótulos de eixo sem sobreposição', () => {
    const host = makeHost(W, H);
    const fill = vi.spyOn(CanvasRenderingContext2D.prototype, 'fill');
    const text = vi.spyOn(CanvasRenderingContext2D.prototype, 'fillText');
    const b = createBars3D(host, { theme: testTheme, ...axes, static: true })!;
    b.setData([
      { i: 0, j: 0, v: 10 },
      { i: 1, j: 2, v: 5 },
      { i: 1, j: 1, v: 0 },
    ]);
    clock.frames(2);
    expect(fill.mock.calls.length).toBeGreaterThanOrEqual(1 + 3 * 2); // floor + ≥ 2 visible faces per bar
    expect(text.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['A', 'B', 'jun', 'ago']));
    b.destroy();
    expect(host.querySelector('canvas')).toBeNull();
  });

  it('mostra a dica da barra sob o ponteiro', () => {
    const host = makeHost(W, H);
    const b = createBars3D(host, {
      theme: testTheme,
      x: ['A'],
      y: ['jun'],
      static: true,
      tip: (c) => ({ title: `valor ${c.v}` }),
    })!;
    b.setData([{ i: 0, j: 0, v: 8 }], 8);
    clock.frames(2);
    const { S, CY } = fitScene(W, H, 0.5, 0.5, 0.5);
    const mid = cameraProject(0, HMAX * 0.9, 0, { yaw: -0.65, pitch: 0.5, scale: S, cx: W / 2, cy: CY, dist: DIST });
    const cv = host.querySelector('canvas')!;
    const tip = host.querySelector<HTMLDivElement>('div[aria-hidden="true"]')!;
    pointer(cv, 'pointermove', mid.x, mid.y);
    expect(tip.textContent).toBe('valor 8');
    expect(tip.style.opacity).toBe('1');
    pointer(cv, 'pointermove', 2, 2);
    expect(tip.style.opacity).toBe('0');
    cv.dispatchEvent(new MouseEvent('pointerleave'));
    b.destroy();
  });

  it('gira, pausa, arrasta, aproxima e volta à posição inicial', () => {
    const host = makeHost(W, H);
    const onStats = vi.fn();
    const b = createBars3D(host, { theme: testTheme, ...axes, reducedMotion: false, onStats })!;
    b.setData([{ i: 0, j: 0, v: 1 }]);
    b.setSpin(true);
    clock.frames(300);
    expect(onStats.mock.calls.length).toBeGreaterThan(200); // keeps animating while spinning
    b.setSpin(false);
    clock.frames(2);
    const n = onStats.mock.calls.length;
    clock.frames(20);
    expect(onStats.mock.calls.length).toBe(n); // idle when paused
    const cv = host.querySelector('canvas')!;
    pointer(cv, 'pointerdown', 100, 100);
    pointer(cv, 'pointermove', 160, 140);
    clock.frames(2);
    expect(cv.style.cursor).toBe('grabbing');
    pointer(cv, 'pointerup', 160, 140);
    pointer(cv, 'pointerup', 160, 140); // second up is a no-op
    expect(cv.style.cursor).toBe('grab');
    b.zoom(1.2);
    b.home();
    clock.frames(2);
    b.destroy();
  });

  it('usa o maior valor como escala quando não recebe máximo', () => {
    const host = makeHost(W, H);
    const b = createBars3D(host, { theme: testTheme, x: ['A'], y: ['jun'], static: true })!;
    b.setData([]);
    b.setData([{ i: 0, j: 0, v: 0 }]);
    clock.frames(2);
    b.destroy();
  });
});

describe('surfaceQuads', () => {
  it('cria (nx−1)×(ny−1) quadriláteros com valor médio e altura proporcional', () => {
    const q = surfaceQuads(
      [
        [0, 2, 4],
        [2, 4, 6],
      ],
      6,
      3,
    );
    expect(q).toHaveLength(2);
    expect(q[0]).toMatchObject({ i: 0, j: 0, value: 2 });
    expect(q[1]!.value).toBe(4);
    expect(q[1]!.corners[2]).toEqual([1, 3, 0.5]); // vertex (2,1): X = 2 − 1, Y = 6/6×3, Z = 1 − 0.5
  });

  it('lida com grade vazia, linha única e máximo zero', () => {
    expect(surfaceQuads([], 1)).toEqual([]);
    expect(surfaceQuads([[1, 2, 3]], 3)).toEqual([]);
    expect(surfaceQuads([[0, 0], [0, 0]], 0)[0]!.corners.every((c) => c[1] === 0)).toBe(true);
  });
});

describe('createSurface3D', () => {
  it('devolve null sem canvas 2D', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null);
    expect(createSurface3D(makeHost(), { theme: testTheme, ...axes })).toBeNull();
  });

  it('desenha a malha e mostra a dica do trecho', () => {
    const host = makeHost(W, H);
    const fill = vi.spyOn(CanvasRenderingContext2D.prototype, 'fill');
    const s = createSurface3D(host, {
      theme: testTheme,
      x: ['S1', 'S2'],
      y: ['a', 'b'],
      static: true,
      tip: (q) => ({ title: `média ${q.value}` }),
    })!;
    s.setData([
      [1, 1],
      [1, 1],
    ]);
    clock.frames(2);
    expect(fill).toHaveBeenCalled();
    const { S, CY } = fitScene(W, H, 0.5, 0.5, 0.5);
    const c = cameraProject(0, HMAX, 0, { yaw: -0.65, pitch: 0.5, scale: S, cx: W / 2, cy: CY, dist: DIST });
    const cv = host.querySelector('canvas')!;
    pointer(cv, 'pointermove', c.x, c.y);
    expect(host.querySelector('div[aria-hidden="true"]')!.textContent).toBe('média 1');
    s.zoom(0.5);
    s.home();
    s.setSpin(false);
    s.destroy();
  });

  it('calcula o máximo da grade quando não é informado', () => {
    const host = makeHost(W, H);
    const s = createSurface3D(host, { theme: testTheme, x: ['a', 'b'], y: ['c', 'd'], static: true })!;
    s.setData([
      [0, 0],
      [0, 0],
    ]);
    clock.frames(2);
    s.destroy();
  });
});
