/**
 * Colours the engine draws with. lite3d stays independent of the UI layer, so the values are injected by the
 * React wrappers from src/components/ui/tokens.ts (`lite3dTheme`). Hex values where the engine mixes colours.
 */
export type Lite3DTheme = {
  font: string;
  ink: string;
  mut: string;
  /** Page background (hex): base colour for shaded bar faces. */
  base: string;
  labelBg: string;
  tipBg: string;
  tipBorder: string;
  /** Globe texture. */
  oceanEdge: string;
  oceanMid: string;
  graticule: string;
  land: string;
  landStroke: string;
  highlightLand: string;
  highlightStroke: string;
  /** Atmosphere glow and globe rim (hex for the glow; any CSS colour for the rim). */
  atmosphere: string;
  rim: string;
  /** Pulsing origin marker (hex). */
  origin: string;
  /** Low → high value scale for bars/surface (hex). */
  scale: readonly string[];
  floor: string;
  floorGrid: string;
};
