# Prompt 03 — Motor 3D `lite3d` em TypeScript (globo, barras e superfície)

## Objetivo
Portar `design-reference/lite3d.js` para `src/lib/lite3d/` em TypeScript, testável, sem WebGL e sem rede, e criar os
wrappers React. Acrescentar `Surface3D` (novo).

## Leia antes
Skill `motor-3d`, ADR 0002, `design-reference/lite3d.js` (API e matemática) e o uso dele em
`design-reference/comex-itajai-3d.html` (seção "3D").

## Tarefas
1. `math.ts` (puro): `projectOrtho(lon, lat, h, view)`, `unprojectOrtho(x, y, view)`, `slerpPath(path, stepDeg)`,
   `cameraProject(X, Y, Z, cam)`, `faceVisible(normal, center, cam)`, `pointInPolygon(pts, x, y)`, `clamp`, `mix`.
2. `world.ts`: carrega `/world/countries-110m.json` (copie de `world-atlas` para `public/world/` no `postinstall`),
   converte com `topojson-client.feature` em anéis `[lon,lat][]`; `paintTexture(ctx, rings, opts)` equiretangular
   1024×512 com destaque do Brasil. Trate polígonos que cruzam o antimeridiano.
3. `globe.ts`: raster por pixel (400 px, iluminação lambert + especular + borda), atmosfera, rotas por grande círculo com
   elevação senoidal e partículas animadas, colunas radiais com brilho, marcador de origem pulsante, rótulos com colisão,
   tooltip, arrastar para girar, zoom por botões, `home()` animado, `setSpin`, `destroy()`.
4. `bars.ts`: barras 3D (grade categoria × categoria × valor), cores por escala, faces sombreadas, piso e rótulos dos
   eixos do lado próximo da câmera, arrastar (yaw/pitch), enquadramento estável para qualquer rotação.
5. `surface.ts` (novo): superfície z = f(x, y) em malha de quadriláteros com cor por valor, desenho do fundo para a
   frente, linhas de grade, mesmos controles das barras. Será usado em "/prazos" (etapa × semana) e "/brasil" (mês × país).
6. `loop.ts`: `requestAnimationFrame` com pausa por `IntersectionObserver` e `document.hidden`; respeita `prefers-reduced-motion`;
   modo estático quando `?static=1` (tempo e ângulos congelados).
7. `labels.ts`: `placeLabels(candidates, bounds)` sem sobreposição e dentro do canvas.
8. Wrappers React em `src/components/charts3d/`: `Globe.tsx`, `Bars3D.tsx`, `Surface3D.tsx` (client components) com
   `aria-label`, botões Pausar/Girar, +, −, Centralizar, e fallback de texto se o canvas 2D não existir.
9. Página `/_3d` (dev) com os três gráficos e dados fixos.

## Testes obrigatórios
```ts
// src/lib/lite3d/math.test.ts
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { projectOrtho, unprojectOrtho, slerpPath, cameraProject } from './math';
const view = { lon0: -48.66, lat0: -26.9, cx: 0, cy: 0, r: 1 };
describe('projeção ortográfica', () => {
  it('coloca o centro da vista no meio e visível', () => {
    const p = projectOrtho(-48.66, -26.9, 0, view);
    expect(p.x).toBeCloseTo(0, 6); expect(p.y).toBeCloseTo(0, 6); expect(p.visible).toBe(true);
  });
  it('esconde o ponto antípoda', () => {
    expect(projectOrtho(131.34, 26.9, 0, view).visible).toBe(false);
  });
  it('é inversível para pontos visíveis', () => {
    fc.assert(fc.property(fc.double({ min: -179, max: 179 }), fc.double({ min: -80, max: 80 }), (lon, lat) => {
      const p = projectOrtho(lon, lat, 0, view);
      fc.pre(p.z > 0.05);
      const q = unprojectOrtho(p.x, p.y, view)!;
      return Math.abs(q.lat - lat) < 1e-6 && Math.abs(((q.lon - lon + 540) % 360) - 180) < 1e-6;
    }));
  });
});
describe('slerpPath', () => {
  it('mantém os extremos e densifica', () => {
    const pts = slerpPath([[-48.66, -26.9], [4.1, 51.95]], 1.5);
    expect(pts[0]).toEqual([-48.66, -26.9]);
    expect(pts.at(-1)).toEqual([4.1, 51.95]);
    expect(pts.length).toBeGreaterThan(40);
  });
});
describe('câmera das barras', () => {
  it('coloca pontos mais altos mais acima na tela (olhando de cima)', () => {
    const cam = { yaw: 0, pitch: 0.5, scale: 50, cx: 0, cy: 0, dist: 14 };
    expect(cameraProject(0, 2, 0, cam).y).toBeLessThan(cameraProject(0, 0, 0, cam).y);
  });
  it('coloca o fundo da cena mais acima que a frente', () => {
    const cam = { yaw: 0, pitch: 0.5, scale: 50, cx: 0, cy: 0, dist: 14 };
    expect(cameraProject(0, 0, 3, cam).y).toBeLessThan(cameraProject(0, 0, -3, cam).y);
  });
});
```
```ts
// src/lib/lite3d/labels.test.ts
import { placeLabels } from './labels';
it('não sobrepõe rótulos e mantém dentro dos limites', () => {
  const out = placeLabels([{ x: 10, y: 10, w: 80, h: 18 }, { x: 15, y: 12, w: 80, h: 18 }, { x: 990, y: 50, w: 80, h: 18 }],
    { w: 1000, h: 500 });
  const shown = out.filter(l => l.shown);
  expect(shown).toHaveLength(2);
  shown.forEach(l => { expect(l.x).toBeGreaterThanOrEqual(0); expect(l.x + l.w).toBeLessThanOrEqual(1000); });
});
```
```ts
// src/lib/lite3d/world.test.ts — fixture TopoJSON mínima: copie design-reference/fixtures/world-mini.topojson.json para tests/fixtures/world/mini.json
import mini from '../../../tests/fixtures/world/mini.json';
import { toRings } from './world';
it('converte TopoJSON em anéis [lon,lat]', () => {
  const rings = toRings(mini as never);
  expect(rings.length).toBeGreaterThan(0);
  rings.flat(2).forEach(v => expect(Number.isFinite(v)).toBe(true));
});
```
```tsx
// src/components/charts3d/Globe.test.tsx (vitest-canvas-mock)
import { render, screen } from '@testing-library/react';
import { Globe } from './Globe';
it('renderiza sem erro com 0 e com 50 rotas e expõe aria-label', () => {
  const { rerender } = render(<Globe routes={[]} bars={[]} label="Rotas de Itajaí" />);
  expect(screen.getByRole('img', { name: /Rotas de Itajaí/ })).toBeInTheDocument();
  const routes = Array.from({ length: 50 }, (_, i) => ({ path: [[-48.66, -26.9], [i * 5 - 120, 10]] as [number, number][], color: '#22D3EE', width: 1 }));
  rerender(<Globe routes={routes} bars={[]} label="Rotas de Itajaí" />);
});
```
```ts
// e2e/visual/3d.spec.ts
import { test, expect } from '@playwright/test';
test('globo renderiza pixels no centro e fundo nas bordas', async ({ page }) => {
  await page.goto('/_3d?static=1');
  const px = await page.locator('[data-testid="globe"] canvas').evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d')!; const w = c.width, h = c.height;
    return { center: Array.from(ctx.getImageData(w / 2, h / 2, 1, 1).data), corner: Array.from(ctx.getImageData(2, 2, 1, 1).data) };
  });
  expect(px.center[3]).toBeGreaterThan(0);
  expect(px.corner[3]).toBe(0);
});
test('3D estático bate com o snapshot', async ({ page }) => {
  await page.goto('/_3d?static=1');
  await expect(page.getByTestId('globe')).toHaveScreenshot('globe.png', { maxDiffPixelRatio: 0.02 });
  await expect(page.getByTestId('bars3d')).toHaveScreenshot('bars3d.png', { maxDiffPixelRatio: 0.02 });
  await expect(page.getByTestId('surface3d')).toHaveScreenshot('surface3d.png', { maxDiffPixelRatio: 0.02 });
});
test('frame médio do globo abaixo de 25 ms', async ({ page }) => {
  await page.goto('/_3d');
  const avg = await page.evaluate(() => (window as any).__lite3dStats?.avgFrameMs ?? 0);
  expect(avg).toBeLessThan(25);
});
```

## Critérios de aceite
- `/_3d` mostra globo, barras e superfície girando; arrastar, +/−, pausar e centralizar funcionam no mouse e no toque.
- Com `prefers-reduced-motion` nada gira. Sem rede o globo continua aparecendo (mundo é asset local).
- Cobertura de `src/lib/lite3d` ≥ 80%.

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(3d): lite3d engine with globe, bars and surface`.
