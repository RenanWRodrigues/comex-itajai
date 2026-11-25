import { describe, it, expect } from 'vitest';
import { color, sky } from './tokens';

// WCAG 2.x contrast, computed against the worst case the UI produces: translucent glass over the brightest sky glow.
type RGB = [number, number, number];
type RGBA = [number, number, number, number];

const parse = (c: string): RGBA => {
  if (c.startsWith('#')) {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const [r = 0, g = 0, b = 0, a = 1] = c
    .replace(/rgba?\(|\)/g, '')
    .split(',')
    .map(Number);
  return [r, g, b, a];
};
const over = (top: string, under: RGB): RGB => {
  const [r, g, b, a] = parse(top);
  return [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a)];
};
const lum = ([r, g, b]: RGB) => {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};
const contrast = (fg: RGB, bg: RGB) => {
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x) as [number, number];
  return (a + 0.05) / (b + 0.05);
};

const skyBase = parse(sky.base[1]).slice(0, 3) as RGB;
const brightestSky = over(sky.glowVioletSoft, over(sky.glowViolet, skyBase));
const backgrounds: Record<string, RGB> = {
  'vidro do cartão': over('rgba(6,8,30,.72)', brightestSky), // lightest end of the glass gradient is still darker
  'cartão de KPI': over(color.surface, brightestSky),
};

const texts = {
  ink: color.ink,
  mut: color.mut,
  dim: color.dim,
  cy: color.cy,
  warnInk: color.warnInk,
  badInk: color.badInk,
  au: color.au,
  ok: color.ok,
};

describe('contraste AA (≥ 4,5:1) do texto sobre o fundo Ylumora', () => {
  for (const [bgName, bg] of Object.entries(backgrounds)) {
    it.each(Object.entries(texts))(`%s sobre ${bgName}`, (_, fg) => {
      expect(contrast(parse(fg).slice(0, 3) as RGB, bg)).toBeGreaterThanOrEqual(4.5);
    });
  }

  // Directly on the sky only the headline (ink) and lede/header (mut) may appear. dim and the semantic colours
  // fall below 4.5:1 over the brightest glow, so they are allowed only inside cards/surfaces (docs/DESIGN_SYSTEM.md).
  it.each([
    ['ink', color.ink],
    ['mut', color.mut],
  ])('%s direto sobre o céu', (_, fg) => {
    expect(contrast(parse(fg).slice(0, 3) as RGB, brightestSky)).toBeGreaterThanOrEqual(4.5);
  });

  it('dim direto sobre o céu ficaria abaixo de AA (por isso só dentro de cartões)', () => {
    expect(contrast(parse(color.dim).slice(0, 3) as RGB, brightestSky)).toBeLessThan(4.5);
  });

  it.each([color.activeFrom, color.activeTo])('texto do botão ativo sobre %s', (bg) => {
    expect(contrast(parse(color.ink).slice(0, 3) as RGB, parse(bg).slice(0, 3) as RGB)).toBeGreaterThanOrEqual(4.5);
  });

  it('o par claro do protótipo falharia (por isso foi escurecido)', () => {
    expect(contrast([255, 255, 255], [0x22, 0xc5, 0xf0])).toBeLessThan(4.5);
  });
});
