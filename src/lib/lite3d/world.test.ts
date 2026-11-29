// @vitest-environment jsdom
import 'vitest-canvas-mock';
import { describe, it, expect, vi } from 'vitest';
import type { Topology } from 'topojson-specification';
import mini from '../../../tests/fixtures/world/mini.json';
import { toRings, toFeatures, unwrapRing, loadWorld, paintTexture, type CountryShape } from './world';
import { testTheme } from './testing/theme';

describe('world', () => {
  it('converte TopoJSON em anéis [lon,lat]', () => {
    const rings = toRings(mini as never);
    expect(rings.length).toBeGreaterThan(0);
    rings.flat(2).forEach((v) => expect(Number.isFinite(v)).toBe(true));
  });

  it('mantém o nome do país em cada polígono', () => {
    expect(toFeatures(mini as never).map((f) => f.name)).toEqual(['Brazil']);
  });

  it('separa MultiPolygon e ignora geometria vazia', () => {
    const topo = {
      type: 'Topology',
      arcs: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
        ],
        [
          [5, 5],
          [6, 5],
          [6, 6],
          [5, 5],
        ],
      ],
      objects: {
        land: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'MultiPolygon', arcs: [[[0]], [[1]]], properties: { name: 'Ilhas' } },
            { type: null },
            { type: 'Point', coordinates: [0, 0] },
          ],
        },
      },
    } as unknown as Topology;
    const f = toFeatures(topo);
    expect(f).toHaveLength(2);
    expect(f.every((x) => x.name === 'Ilhas')).toBe(true);
    expect(toFeatures({ type: 'Topology', arcs: [], objects: {} } as unknown as Topology)).toEqual([]);
  });

  it('desenrola anéis que cruzam o antimeridiano', () => {
    expect(
      unwrapRing([
        [170, 0],
        [-175, 0],
        [-170, 5],
        [175, 5],
      ]),
    ).toEqual([
      [170, 0],
      [185, 0],
      [190, 5],
      [175, 5],
    ]);
    expect(
      unwrapRing([
        [-170, 0],
        [175, 1],
      ]),
    ).toEqual([
      [-170, 0],
      [-185, 1],
    ]);
  });

  it('carrega o mapa do próprio app e tolera falha sem quebrar', async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify(mini)));
    expect(await loadWorld('/world/x.json', ok as never)).toHaveLength(1);
    expect(ok).toHaveBeenCalledWith('/world/x.json');
    expect(await loadWorld('/x', (async () => new Response('', { status: 404 })) as never)).toEqual([]);
    expect(
      await loadWorld('/x', (async () => {
        throw new Error('offline');
      }) as never),
    ).toEqual([]);
  });

  it('pinta oceano, grade e destaca o país escolhido', () => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const world: CountryShape[] = [
      ...toFeatures(mini as never),
      {
        name: 'Outro',
        rings: [
          [
            [10, 10],
            [20, 10],
            [20, 20],
          ],
        ],
      },
    ];
    const fills: string[] = [];
    const fill = vi.spyOn(ctx, 'fill').mockImplementation(function (this: CanvasRenderingContext2D) {
      fills.push(String(this.fillStyle));
    });
    paintTexture(ctx, world, { width: 256, height: 128, theme: testTheme, highlight: 'Brazil' });
    expect(fill).toHaveBeenCalledTimes(2);
    expect(fills[0]?.toLowerCase()).toBe(testTheme.highlightLand.toLowerCase());
    expect(fills[1]?.toLowerCase()).toBe(testTheme.land.toLowerCase());
  });

  it('só repete nas bordas o anel que cruza (ou toca) o antimeridiano', () => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const starts: number[] = [];
    vi.spyOn(ctx, 'moveTo').mockImplementation((x: number) => void starts.push(x));
    const shape = (name: string, ring: [number, number][]): CountryShape => ({ name, rings: [ring] });
    const draw = (s: CountryShape) => {
      starts.length = 0;
      paintTexture(ctx, [s], { width: 360, height: 180, theme: testTheme });
      return starts.length - 18; // rings drawn = moveTo calls minus the graticule (13 meridians + 5 parallels)
    };
    expect(draw(shape('Meio', [[10, 10], [20, 10], [20, 20]]))).toBe(1);
    expect(draw(shape('Fiji', [[175, -17], [-178, -17], [-178, -18]]))).toBe(2); // unwraps to 175…182: also at x − W
    expect(draw(shape('Toca', [[170, 70], [180, 70], [180, 65]]))).toBe(2); // the stroke on lon 180 spills to x = 0
  });
});
