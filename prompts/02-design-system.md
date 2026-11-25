# Prompt 02 — Design system Ylumora e fundo espacial

## Objetivo
Implementar tokens, tipografia, fundo espacial e componentes base idênticos ao visual de `design-reference/`.

## Leia antes
Skill `ylumora-design`, `docs/DESIGN_SYSTEM.md`, `design-reference/comex-itajai-3d.html` (CSS), imagem
`design-reference/assets/site-ylumora.png`.

## Tarefas
1. `src/components/ui/tokens.ts` (objeto tipado) + `src/app/globals.css` com as mesmas variáveis CSS.
2. Fonte Inter via `next/font/google` (400, 500, 600, 700, 800).
3. `<Sky />`: camadas do DESIGN_SYSTEM (gradientes, canvas de estrelas com semente, SVG de órbitas/galáxias, horizonte do planeta).
   Estrelas: função pura `generateStars(seed, w, h)` testável; canvas redesenha no resize.
4. `<Logo />` usando `public/brand/logo-ylumora-ai.png` (copie de `design-reference/assets/`).
5. Componentes: `Card`, `Kpi`, `Pill`, `SegmentedControl`, `Select`, `Table` (com modo empilhado < 600 px), `Legend`,
   `Tooltip`, `EmptyState`, `ErrorState`, `Skeleton`, `SourceBadge`, `DashboardShell` (Sky + cabeçalho + título-achado + slot de filtros).
6. `src/domain/format.ts`: `fmtPct`, `fmtInt`, `fmtDec`, `fmtUsd` (compacto "US$ 82 mil"), `fmtBrl` ("R$ 0,47 mi"), `fmtDays`, `fmtDate`.
7. Página `/_design` (só em dev) mostrando todos os componentes e estados.

## Testes obrigatórios
```ts
// src/domain/format.test.ts
import { describe, it, expect } from 'vitest';
import { fmtPct, fmtUsd, fmtBrl, fmtInt, fmtDays } from './format';
describe('format pt-BR', () => {
  it('formata percentuais com 1 casa', () => expect(fmtPct(0.7712)).toBe('77,1%'));
  it('mostra traço para null', () => expect(fmtPct(null)).toBe('—'));
  it('compacta dólares', () => expect(fmtUsd(82_340)).toBe('US$ 82 mil'));
  it('compacta reais em milhões', () => expect(fmtBrl(470_000)).toBe('R$ 0,47 mi'));
  it('separa milhares com ponto', () => expect(fmtInt(1366)).toBe('1.366'));
  it('formata dias', () => expect(fmtDays(2.25)).toBe('2,3 dias'));
});
```
```tsx
// src/components/ui/Kpi.test.tsx
import { render, screen } from '@testing-library/react';
import { Kpi } from './Kpi';
it('mostra valor, nota e semântica sem depender só de cor', () => {
  render(<Kpi label="OTIF" value="77,1%" note="meta 95%" tone="bad" />);
  expect(screen.getByText('OTIF')).toBeInTheDocument();
  expect(screen.getByText('meta 95%')).toHaveAttribute('data-tone', 'bad');
});
```
```ts
// src/components/ui/sky/stars.test.ts
import { generateStars } from './stars';
it('gera as mesmas estrelas para a mesma semente', () => {
  expect(generateStars(7, 1440, 900)).toEqual(generateStars(7, 1440, 900));
});
it('gera ~1 estrela por 1.400 px²', () => {
  const n = generateStars(7, 1400, 1000).length; expect(n).toBeGreaterThan(900); expect(n).toBeLessThan(1100);
});
```
```ts
// e2e/visual/design.spec.ts
import { test, expect } from '@playwright/test';
test('página de design no visual Ylumora', async ({ page }) => {
  await page.goto('/_design?static=1');
  await expect(page).toHaveScreenshot('design-system.png', { fullPage: true, maxDiffPixelRatio: 0.02 });
});
```
```ts
// e2e/a11y.spec.ts (comece aqui e acrescente páginas nos próximos prompts)
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
test('design system sem violações sérias', async ({ page }) => {
  await page.goto('/_design');
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter(v => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});
```

## Critérios de aceite
- `/_design` lado a lado com `design-reference/comex-itajai-3d.html` está visualmente equivalente (cores, vidro, fundo).
- Contraste AA em todos os textos sobre os cartões.

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(ui): Ylumora design system and space background`.
