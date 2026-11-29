/** World map: TopoJSON → [lon, lat] rings, and the equirectangular texture the globe raster samples. */
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { LonLat } from './math';
import type { Lite3DTheme } from './theme';

export type Ring = LonLat[];
export type CountryShape = { name: string; rings: Ring[] };

/** Served by the app itself (copied from world-atlas on install) — the globe never needs the network. */
export const WORLD_URL = '/world/countries-110m.json';

type Geometry = { type: string; coordinates: unknown };
type Feature = { properties?: { name?: string } | null; geometry: Geometry | null };

/** TopoJSON topology (first object, or `countries`) → one entry per polygon with its name. */
export function toFeatures(topology: Topology): CountryShape[] {
  const key = 'countries' in topology.objects ? 'countries' : Object.keys(topology.objects)[0];
  if (!key) return [];
  const fc = feature(topology, topology.objects[key] as GeometryCollection) as unknown as { features: Feature[] };
  const out: CountryShape[] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    if (!g) continue;
    const name = f.properties?.name ?? '';
    const polys = g.type === 'Polygon' ? [g.coordinates as Ring[]] : g.type === 'MultiPolygon' ? (g.coordinates as Ring[][]) : [];
    for (const rings of polys) out.push({ name, rings });
  }
  return out;
}

/** All rings of the topology, flattened. */
export function toRings(topology: Topology): Ring[] {
  return toFeatures(topology).flatMap((f) => f.rings);
}

/**
 * Makes a ring's longitudes continuous (no jump > 180° between neighbours), so a polygon that crosses the
 * antimeridian is one shape spanning e.g. 170…190 instead of two halves joined across the whole map.
 */
export function unwrapRing(ring: Ring): Ring {
  const out: Ring = [];
  let offset = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lon, lat] = ring[i]!;
    if (i > 0) {
      const prev = ring[i - 1]![0];
      const d = lon - prev;
      if (d > 180) offset -= 360;
      else if (d < -180) offset += 360;
    }
    out.push([lon + offset, lat]);
  }
  return out;
}

export async function loadWorld(url = WORLD_URL, fetcher: typeof fetch = fetch): Promise<CountryShape[]> {
  try {
    const res = await fetcher(url);
    if (!res.ok) return [];
    return toFeatures((await res.json()) as Topology);
  } catch {
    // Without the map the globe still renders (ocean, routes, columns) — never break the page.
    return [];
  }
}

/** Paints the equirectangular texture (lon −180…180 → x, lat 90…−90 → y), Brazil or `highlight` emphasised. */
export function paintTexture(
  ctx: CanvasRenderingContext2D,
  world: readonly CountryShape[],
  opts: { width: number; height: number; theme: Lite3DTheme; highlight?: string },
) {
  const { width: W, height: H, theme } = opts;
  const ocean = ctx.createLinearGradient(0, 0, 0, H);
  ocean.addColorStop(0, theme.oceanEdge);
  ocean.addColorStop(0.5, theme.oceanMid);
  ocean.addColorStop(1, theme.oceanEdge);
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = theme.graticule;
  ctx.lineWidth = 1;
  for (let l = -180; l <= 180; l += 30) {
    const x = ((l + 180) / 360) * W;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let p = -60; p <= 60; p += 30) {
    const y = ((90 - p) / 180) * H;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  for (const shape of world) {
    const me = shape.name === opts.highlight;
    ctx.beginPath();
    // Each ring is unwrapped once and drawn at its place; only a ring that crosses the antimeridian (unwrapped beyond
    // ±180°) is drawn again one map width left/right, so it appears on both edges. Drawing every ring three times
    // (as before) gave the same pixels at ~3× the cost — it dominated the main-thread time of pages with the globe.
    for (const raw of shape.rings) {
      const ring = unwrapRing(raw);
      let min = Infinity;
      let max = -Infinity;
      for (const [lon] of ring) {
        if (lon < min) min = lon;
        if (lon > max) max = lon;
      }
      const shifts = [0, ...(max >= 180 ? [-W] : []), ...(min <= -180 ? [W] : [])]; // touching ±180 too: the stroke spills over
      for (const shift of shifts) {
        ring.forEach(([lon, lat], i) => {
          const x = ((lon + 180) / 360) * W + shift;
          const y = ((90 - lat) / 180) * H;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
    }
    ctx.fillStyle = me ? theme.highlightLand : theme.land;
    ctx.fill('evenodd');
    ctx.strokeStyle = me ? theme.highlightStroke : theme.landStroke;
    ctx.lineWidth = me ? 2 : 0.8;
    ctx.stroke();
  }
}
