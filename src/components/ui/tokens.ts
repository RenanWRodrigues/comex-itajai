import type { Lite3DTheme } from '@/lib/lite3d/theme';

/**
 * Ylumora design tokens (docs/DESIGN_SYSTEM.md). The single source of colour, radius, glass and type values.
 * `src/app/globals.css` declares the same values as CSS custom properties; tokens.test.ts keeps both in sync.
 * Components use `var(--…)` in CSS and this object only where CSS cannot reach (canvas, SVG maths).
 */

export const color = {
  bg: '#04051A',
  ink: '#F5F7FB',
  mut: '#B4BCD6',
  dim: '#8F98B8',
  line: 'rgba(140,150,255,.2)',
  lineSoft: 'rgba(140,150,255,.12)',
  cy: '#22D3EE',
  vi: '#8B5CF6',
  mg: '#EC4899',
  au: '#E8C26A',
  ok: '#34D399',
  /** Text versions of warn/bad: lighter than --vi/--mg so they reach AA on dark glass. */
  warnInk: '#B9A6FF',
  badInk: '#FF7AB4',
  pillWarnInk: '#C9B8FF',
  pillGoodBg: 'rgba(34,211,238,.14)',
  pillWarnBg: 'rgba(139,92,246,.2)',
  pillBadBg: 'rgba(236,72,153,.18)',
  pillRefBg: 'rgba(232,194,106,.16)',
  surface: 'rgba(11,13,42,.62)',
  field: 'rgba(4,5,26,.75)',
  /** Active segmented button: darker cyan→violet so white text keeps ≥ 4.5:1 (prototype's lighter pair fails AA). */
  activeFrom: '#0E7490',
  activeTo: '#6D28D9',
} as const;

export const gradient = {
  main: 'linear-gradient(90deg,#22D3EE,#8B5CF6 55%,#EC4899)',
  title: 'linear-gradient(90deg,#F43F8E,#8B5CF6 45%,#00C8FF 80%)',
  glass: 'linear-gradient(180deg,rgba(14,16,52,.62),rgba(6,8,30,.72))',
  active: 'linear-gradient(90deg,#0E7490,#6D28D9)',
} as const;

export const radius = { sm: 14, md: 18, pill: 999 } as const;

export const blur = { glass: 14, surface: 12 } as const;

export const space = { gap: 14, maxWidth: 1360 } as const;

export const breakpoint = { stack: 1080, compact: 640, table: 600 } as const;

/** Space background (<Sky />) palette. */
export const sky = {
  base: ['#05061C', '#080A2C', '#04051A'],
  glowViolet: 'rgba(110,60,200,.55)',
  glowVioletSoft: 'rgba(140,80,220,.35)',
  glowBlue: 'rgba(30,60,160,.45)',
  glowBlueDeep: 'rgba(20,40,120,.4)',
  glowIndigo: 'rgba(60,40,140,.35)',
  orbitFrom: '#22D3EE',
  orbitMid: '#3B6FE0',
  orbitTo: '#8B5CF6',
  star: '#DCE6FF',
  horizonGlow: 'rgba(90,150,255,.55)',
  horizonFill: '#050820',
} as const;

/** Semantic tones: cyan = good, violet = attention, pink = bad, gold = reference. Never colour alone. */
export type Tone = 'good' | 'warn' | 'bad' | 'ref';

export const toneInk: Record<Tone, string> = {
  good: color.cy,
  warn: color.warnInk,
  bad: color.badInk,
  ref: color.au,
};

/** CSS custom properties exactly as declared in globals.css (name → value). */
export const cssVars: Record<string, string> = {
  '--bg': color.bg,
  '--ink': color.ink,
  '--mut': color.mut,
  '--dim': color.dim,
  '--line': color.line,
  '--line-soft': color.lineSoft,
  '--cy': color.cy,
  '--vi': color.vi,
  '--mg': color.mg,
  '--au': color.au,
  '--ok': color.ok,
  '--warn-ink': color.warnInk,
  '--bad-ink': color.badInk,
  '--pill-warn-ink': color.pillWarnInk,
  '--pill-good-bg': color.pillGoodBg,
  '--pill-warn-bg': color.pillWarnBg,
  '--pill-bad-bg': color.pillBadBg,
  '--pill-ref-bg': color.pillRefBg,
  '--surface': color.surface,
  '--field': color.field,
  '--grad': gradient.main,
  '--grad-title': gradient.title,
  '--glass': gradient.glass,
  '--grad-active': gradient.active,
  '--r-sm': `${radius.sm}px`,
  '--r-md': `${radius.md}px`,
  '--r-pill': `${radius.pill}px`,
  '--blur-glass': `${blur.glass}px`,
  '--blur-surface': `${blur.surface}px`,
  '--gap': `${space.gap}px`,
  '--max-w': `${space.maxWidth}px`,
};

/** Colours injected into the lite3d engine (src/lib/lite3d stays independent of the UI layer). */
export const lite3dTheme: Lite3DTheme = {
  font: 'Inter, system-ui, sans-serif',
  ink: color.ink,
  mut: color.mut,
  base: color.bg,
  labelBg: 'rgba(4,5,26,0.78)',
  tipBg: 'rgba(11,13,42,.94)',
  tipBorder: color.vi,
  oceanEdge: '#0B1650',
  oceanMid: '#0A1240',
  graticule: 'rgba(120,140,255,0.16)',
  land: '#1C2468',
  landStroke: 'rgba(96,130,255,0.75)',
  highlightLand: '#1E5F86',
  highlightStroke: color.cy,
  atmosphere: '#5B8CFF',
  rim: 'rgba(140,190,255,0.55)',
  origin: color.cy,
  scale: [color.cy, color.vi, color.mg],
  floor: 'rgba(34,40,110,0.25)',
  floorGrid: 'rgba(140,150,255,0.22)',
};

/** Route/column colour by on-time performance (semantic: cyan ≥ 90 %, violet 80–90 %, pink < 80 %). */
export const otdColor = (otd: number) => (otd >= 0.9 ? color.cy : otd >= 0.8 ? color.vi : color.mg);
