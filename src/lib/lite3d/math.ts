/**
 * Pure maths for lite3d (no DOM). Conventions in .claude/skills/motor-3d/SKILL.md:
 * geographic points are [lon, lat] in degrees; altitude h is relative to the radius (0 = surface).
 */

export type LonLat = [lon: number, lat: number];
export type Vec3 = [number, number, number];
export type RGB = [number, number, number];

export const DEG = Math.PI / 180;

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Linear interpolation between two colours (rounded channels). */
export const mix = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** Colour along a multi-stop scale for t in [0, 1]. */
export function colorAt(stops: readonly RGB[], t: number): RGB {
  if (stops.length === 0) return [255, 255, 255];
  if (stops.length === 1) return stops[0]!;
  const x = clamp(t, 0, 1) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i]!, stops[i + 1]!, x - i);
}

/* ---------------- Orthographic globe ---------------- */

/** Globe view: rotation centre (lon0 yaw, lat0 tilt) and screen placement of a disc of radius r. */
export type OrthoView = { lon0: number; lat0: number; cx: number; cy: number; r: number };

export type Projected = { x: number; y: number; z: number; visible: boolean };

export function projectOrtho(lon: number, lat: number, h: number, view: OrthoView): Projected {
  const l = (lon - view.lon0) * DEG;
  const p = lat * DEG;
  const cp = Math.cos(p);
  const x1 = cp * Math.sin(l);
  const y1 = Math.sin(p);
  const z1 = cp * Math.cos(l);
  const c = Math.cos(view.lat0 * DEG);
  const s = Math.sin(view.lat0 * DEG);
  const y = y1 * c - z1 * s;
  const z = y1 * s + z1 * c;
  const k = 1 + h;
  // Behind the globe but elevated far enough to peek out around the disc edge → still visible.
  const visible = z > 0 || (x1 * x1 + y * y) * k * k > 1.0005;
  return { x: view.cx + view.r * k * x1, y: view.cy - view.r * k * y, z, visible };
}

/** Screen point on the disc → [lon, lat] (null outside the disc). Inverse used by the per-pixel raster. */
export function unprojectOrtho(x: number, y: number, view: OrthoView): { lon: number; lat: number } | null {
  const nx = (x - view.cx) / view.r;
  const ny = -(y - view.cy) / view.r;
  const r2 = nx * nx + ny * ny;
  if (r2 > 1) return null;
  const nz = Math.sqrt(1 - r2);
  const c = Math.cos(view.lat0 * DEG);
  const s = Math.sin(view.lat0 * DEG);
  const y1 = ny * c + nz * s;
  const z1 = -ny * s + nz * c;
  const lat = Math.asin(clamp(y1, -1, 1)) / DEG;
  let lon = view.lon0 + Math.atan2(nx, z1) / DEG;
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return { lon, lat };
}

const toVec = ([lo, la]: LonLat): Vec3 => [
  Math.cos(la * DEG) * Math.sin(lo * DEG),
  Math.sin(la * DEG),
  Math.cos(la * DEG) * Math.cos(lo * DEG),
];

/**
 * Angle between two unit vectors in radians, via atan2(|a×b|, a·b): accurate for tiny and near-antipodal
 * angles, where acos(a·b) loses precision.
 */
function vecAngle(a: Vec3, b: Vec3): number {
  const cx = a[1] * b[2] - a[2] * b[1];
  const cy = a[2] * b[0] - a[0] * b[2];
  const cz = a[0] * b[1] - a[1] * b[0];
  return Math.atan2(Math.hypot(cx, cy, cz), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
}

/** Great-circle angle between two points, in degrees. */
export function angularDistance(a: LonLat, b: LonLat): number {
  return vecAngle(toVec(a), toVec(b)) / DEG;
}

/**
 * Densifies a waypoint path along great circles, one point every `stepDeg` (at least 2 per segment).
 * The original waypoints are kept exactly (first, intermediate and last).
 */
export function slerpPath(path: readonly LonLat[], stepDeg = 1.5): LonLat[] {
  if (path.length < 2) return path.map((p) => [p[0], p[1]]);
  const out: LonLat[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const pa = path[i]!;
    const pb = path[i + 1]!;
    const a = toVec(pa);
    const b = toVec(pb);
    const ang = vecAngle(a, b);
    const n = Math.max(2, Math.ceil(ang / DEG / stepDeg));
    out.push([pa[0], pa[1]]);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const sa = ang < 1e-9 ? 1 - t : Math.sin((1 - t) * ang) / Math.sin(ang);
      const sb = ang < 1e-9 ? t : Math.sin(t * ang) / Math.sin(ang);
      const p: Vec3 = [a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb];
      out.push([Math.atan2(p[0], p[2]) / DEG, Math.asin(clamp(p[1], -1, 1)) / DEG]);
    }
  }
  const last = path[path.length - 1]!;
  out.push([last[0], last[1]]);
  return out;
}

/** Sinusoidal elevation along an arc: 0 at both ends, `h` in the middle. */
export const arcHeight = (i: number, n: number, h: number) => (n <= 1 ? 0 : h * Math.sin((Math.PI * i) / (n - 1)));

/* ---------------- Perspective camera (bars, surface) ---------------- */

/** World (X, Y up, Z depth) camera: yaw around Y, pitch looking down, perspective distance `dist`. */
export type Camera = { yaw: number; pitch: number; scale: number; cx: number; cy: number; dist: number };

/** Rotates a world vector into camera space (no translation/perspective). */
export function rotateToCamera(X: number, Y: number, Z: number, cam: Pick<Camera, 'yaw' | 'pitch'>): Vec3 {
  const c = Math.cos(cam.yaw);
  const s = Math.sin(cam.yaw);
  const x1 = X * c - Z * s;
  const z1 = X * s + Z * c;
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  return [x1, Y * cp + z1 * sp, -Y * sp + z1 * cp];
}

export function cameraProject(X: number, Y: number, Z: number, cam: Camera): { x: number; y: number; z: number } {
  const [x1, y2, z2] = rotateToCamera(X, Y, Z, cam);
  const k = (cam.scale * cam.dist) / (cam.dist + z2);
  return { x: cam.cx + x1 * k, y: cam.cy - y2 * k, z: z2 };
}

/** Back-face culling: a face is visible when its normal points towards the eye at (0, 0, −dist). */
export function faceVisible(normal: Vec3, center: Vec3, cam: Camera): boolean {
  const n = rotateToCamera(normal[0], normal[1], normal[2], cam);
  const c = rotateToCamera(center[0], center[1], center[2], cam);
  return n[0] * c[0] + n[1] * c[1] + n[2] * (c[2] + cam.dist) < 0;
}

/** Even–odd point-in-polygon test (screen space), used for hover hit-testing. */
export function pointInPolygon(pts: readonly { x: number; y: number }[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Shortest equivalent rotation target: from `from` to `to` (degrees) without spinning the long way round. */
export function shortestLon(from: number, to: number): number {
  return from - (((((from - to) % 360) + 540) % 360) - 180);
}
