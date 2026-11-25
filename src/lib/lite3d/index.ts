/** lite3d — 3D charts on a 2D canvas, no WebGL (ADR 0002). Public API used by src/components/charts3d. */
export { createGlobe, type GlobeData, type GlobeRoute, type GlobeBar, type GlobeOrigin, type GlobeHandle } from './globe';
export { createBars3D, type BarCell, type Bars3DHandle } from './bars';
export { createSurface3D, surfaceQuads, type SurfaceGrid, type SurfaceQuad, type Surface3DHandle } from './surface';
export { loadWorld, WORLD_URL, type CountryShape } from './world';
export { isStaticMode, prefersReducedMotion, type FrameStats } from './loop';
export type { Tip } from './dom';
export type { Lite3DTheme } from './theme';
export type { LonLat } from './math';
