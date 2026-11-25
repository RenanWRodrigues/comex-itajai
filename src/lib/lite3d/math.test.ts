import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  projectOrtho,
  unprojectOrtho,
  slerpPath,
  cameraProject,
  faceVisible,
  pointInPolygon,
  angularDistance,
  arcHeight,
  colorAt,
  hexToRgb,
  mix,
  rgba,
  clamp,
  shortestLon,
  type LonLat,
} from './math';

const view = { lon0: -48.66, lat0: -26.9, cx: 0, cy: 0, r: 1 };

describe('projeção ortográfica', () => {
  it('coloca o centro da vista no meio e visível', () => {
    const p = projectOrtho(-48.66, -26.9, 0, view);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(0, 6);
    expect(p.visible).toBe(true);
  });

  it('esconde o ponto antípoda', () => {
    expect(projectOrtho(131.34, 26.9, 0, view).visible).toBe(false);
  });

  it('é inversível para pontos visíveis', () => {
    fc.assert(
      fc.property(fc.double({ min: -179, max: 179 }), fc.double({ min: -80, max: 80 }), (lon, lat) => {
        const p = projectOrtho(lon, lat, 0, view);
        fc.pre(p.z > 0.05);
        const q = unprojectOrtho(p.x, p.y, view)!;
        return Math.abs(q.lat - lat) < 1e-6 && Math.abs(((q.lon - lon + 540) % 360) - 180) < 1e-6;
      }),
    );
  });

  it('mantém pontos da superfície dentro do disco', () => {
    fc.assert(
      fc.property(fc.double({ min: -180, max: 180, noNaN: true }), fc.double({ min: -90, max: 90, noNaN: true }), (lon, lat) => {
        const p = projectOrtho(lon, lat, 0, { ...view, cx: 200, cy: 100, r: 80 });
        return Math.hypot(p.x - 200, p.y - 100) <= 80 + 1e-9;
      }),
    );
  });

  it('mostra ponto elevado atrás do globo quando sai do disco', () => {
    // Just behind the limb: hidden on the surface, visible when raised 30 %.
    const lon = view.lon0 + 95;
    expect(projectOrtho(lon, 0, 0, { ...view, lat0: 0 }).visible).toBe(false);
    expect(projectOrtho(lon, 0, 0.3, { ...view, lat0: 0 }).visible).toBe(true);
  });

  it('devolve null fora do disco', () => {
    expect(unprojectOrtho(1.2, 0, view)).toBeNull();
  });

  it('respeita centro e raio da tela', () => {
    const p = projectOrtho(-48.66, -26.9, 0, { ...view, cx: 300, cy: 200, r: 150 });
    expect(p.x).toBeCloseTo(300, 6);
    expect(p.y).toBeCloseTo(200, 6);
  });
});

describe('slerpPath', () => {
  it('mantém os extremos e densifica', () => {
    const pts = slerpPath([[-48.66, -26.9], [4.1, 51.95]], 1.5);
    expect(pts[0]).toEqual([-48.66, -26.9]);
    expect(pts.at(-1)).toEqual([4.1, 51.95]);
    expect(pts.length).toBeGreaterThan(40);
  });

  it('mantém os pontos de passagem originais', () => {
    const via: LonLat[] = [[-48.66, -26.9], [-30, -36], [18.5, -36.5]];
    const pts = slerpPath(via, 2);
    expect(pts).toContainEqual([-30, -36]);
  });

  it('nenhum passo excede o pedido e a soma dos passos é a distância angular', () => {
    fc.assert(
      fc.property(
        fc.tuple(fc.double({ min: -170, max: 170, noNaN: true }), fc.double({ min: -70, max: 70, noNaN: true })),
        fc.tuple(fc.double({ min: -170, max: 170, noNaN: true }), fc.double({ min: -70, max: 70, noNaN: true })),
        (a, b) => {
          fc.pre(angularDistance(a, b) < 170);
          const pts = slerpPath([a, b], 3);
          let total = 0;
          for (let i = 1; i < pts.length; i++) {
            const d = angularDistance(pts[i - 1]!, pts[i]!);
            if (d > 3 + 1e-6) return false;
            total += d;
          }
          return Math.abs(total - angularDistance(a, b)) < 1e-6;
        },
      ),
    );
  });

  it('mede com precisão distâncias minúsculas (regressão: acos perdia precisão)', () => {
    const a: LonLat = [0, -0.0000010456548945759365];
    expect(angularDistance(a, [0, 0])).toBeCloseTo(0.0000010456548945759365, 12);
    const pts = slerpPath([a, [0, 0]], 3);
    expect(angularDistance(pts[0]!, pts[1]!) + angularDistance(pts[1]!, pts[2]!)).toBeCloseTo(0.0000010456548945759365, 12);
  });

  it('trata ponto repetido e caminho curto', () => {
    expect(slerpPath([[10, 10], [10, 10]])).toHaveLength(3);
    expect(slerpPath([[10, 10]])).toEqual([[10, 10]]);
  });
});

describe('arcHeight', () => {
  it('é zero nas pontas e máxima no meio', () => {
    expect(arcHeight(0, 11, 0.3)).toBe(0);
    expect(arcHeight(10, 11, 0.3)).toBeCloseTo(0, 12);
    expect(arcHeight(5, 11, 0.3)).toBeCloseTo(0.3, 12);
    expect(arcHeight(0, 1, 0.3)).toBe(0);
  });
});

describe('câmera das barras', () => {
  const cam = { yaw: 0, pitch: 0.5, scale: 50, cx: 0, cy: 0, dist: 14 };

  it('coloca pontos mais altos mais acima na tela (olhando de cima)', () => {
    expect(cameraProject(0, 2, 0, cam).y).toBeLessThan(cameraProject(0, 0, 0, cam).y);
  });

  it('coloca o fundo da cena mais acima que a frente', () => {
    expect(cameraProject(0, 0, 3, cam).y).toBeLessThan(cameraProject(0, 0, -3, cam).y);
  });

  it('perspectiva encolhe o que está longe', () => {
    const near = cameraProject(1, 0, -3, cam);
    const far = cameraProject(1, 0, 3, cam);
    expect(Math.abs(far.x)).toBeLessThan(Math.abs(near.x));
  });

  it('faces voltadas para a câmera são visíveis e as de trás não', () => {
    expect(faceVisible([0, 0, -1], [0, 0.5, -0.3], cam)).toBe(true); // front face
    expect(faceVisible([0, 0, 1], [0, 0.5, 0.3], cam)).toBe(false); // back face
    expect(faceVisible([0, 1, 0], [0, 1, 0], cam)).toBe(true); // top, seen from above
  });
});

describe('pointInPolygon', () => {
  const sq = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  it('acerta dentro e fora', () => {
    expect(pointInPolygon(sq, 5, 5)).toBe(true);
    expect(pointInPolygon(sq, 15, 5)).toBe(false);
  });
});

describe('cores e utilitários', () => {
  it('converte hex e mistura', () => {
    expect(hexToRgb('#22D3EE')).toEqual([34, 211, 238]);
    expect(mix([0, 0, 0], [255, 255, 255], 0.5)).toEqual([128, 128, 128]);
    expect(rgba([1, 2, 3], 0.5)).toBe('rgba(1,2,3,0.5)');
  });

  it('percorre a escala de cores', () => {
    const stops = [hexToRgb('#000000'), hexToRgb('#FF0000'), hexToRgb('#FFFFFF')];
    expect(colorAt(stops, 0)).toEqual([0, 0, 0]);
    expect(colorAt(stops, 0.5)).toEqual([255, 0, 0]);
    expect(colorAt(stops, 1)).toEqual([255, 255, 255]);
    expect(colorAt(stops, 2)).toEqual([255, 255, 255]);
    expect(colorAt([[1, 2, 3]], 0.7)).toEqual([1, 2, 3]);
    expect(colorAt([], 0.7)).toEqual([255, 255, 255]);
  });

  it('limita valores', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
  });

  it('gira pelo caminho mais curto', () => {
    expect(shortestLon(170, -170)).toBe(190);
    expect(shortestLon(-30, -48)).toBe(-48);
    expect(shortestLon(400, -30)).toBe(330);
  });
});
