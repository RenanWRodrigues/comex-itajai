import { globSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { cssVars, toneInk, color, otdColor } from './tokens';

const css = readFileSync('src/app/globals.css', 'utf8');
const declared = Object.fromEntries(
  [...css.matchAll(/^\s*(--[a-z-]+):\s*([^;]+);/gm)].map((m) => [m[1], (m[2] ?? '').trim()]),
);

describe('tokens', () => {
  it('declara em globals.css exatamente as variáveis de tokens.ts', () => {
    expect(declared).toEqual(cssVars);
  });

  it('mapeia a semântica das metas para cores fixas', () => {
    expect(toneInk).toEqual({ good: color.cy, warn: color.warnInk, bad: color.badInk, ref: color.au });
  });
});

describe('otdColor', () => {
  it.each([
    [0.95, color.cy],
    [0.9, color.cy],
    [0.85, color.vi],
    [0.8, color.vi],
    [0.62, color.mg],
  ])('OTD %d → cor da faixa', (otd, c) => expect(otdColor(otd)).toBe(c));
});

describe('regra 8 do CLAUDE.md — só tokens nos componentes', () => {
  // Hex/rgb literals are allowed only in tokens.ts and globals.css; components use var(--…) or the tokens object.
  const files = globSync('src/{components,app}/**/*.{ts,tsx,css}').filter(
    (f) => !/tokens\.ts$|globals\.css$|\.test\.tsx?$/.test(f.replaceAll('\\', '/')),
  );

  it.each(files)('%s não tem cor solta', (file) => {
    const src = readFileSync(file, 'utf8');
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });
});

describe('larguras que não dependem da fonte (CLS)', () => {
  // `ch` is the width of the "0" of the font in use: while the fallback font shows (before Inter arrives) a column
  // sized in ch is narrower, text re-wraps when Inter loads and everything below jumps (CLS 0.396 on /rotas, prompt 20).
  const sheets = globSync('src/{components,app}/**/*.css');

  it.each(sheets)('%s não dimensiona em ch', (file) => {
    const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/(?:^|[\s:(,])-?\d*\.?\d+ch\b/m);
  });
});
