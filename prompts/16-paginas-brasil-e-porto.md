# Prompt 16 — Páginas "Brasil" (/brasil) e "Porto" (/porto)

## /brasil — comércio exterior Brasil × SC × Itajaí
Referência: `design-reference/globo-comercio-exterior-3d.html`.
- Título-achado (ex.: "Itajaí responde por X% das importações de SC; China lidera").
- Filtros: fluxo, ano/mês, recorte (Brasil, SC, URF Itajaí, município Itajaí/Navegantes), SH2.
- **Globo 3D de parceiros** (arcos a partir de Itajaí ou de Santos conforme recorte; cor pela variação a/a; colunas por valor).
- **Superfície 3D** mês × top 12 países × FOB.
- 2D: ranking de países, decomposição preço × volume (top 10 SH4), concentração (HHI), série mensal com ano anterior.
- KPIs: FOB, variação a/a, participação de Itajaí, preço médio US$/kg, frete/FOB (importação), HHI.

## /porto — complexo Itajaí–Navegantes (ANTAQ)
- Título-achado (ex.: "Espera média para atracar em Itajaí subiu para X h em outubro").
- Filtros: período, portos de comparação, tipo de navegação.
- **Barras 3D** porto × mês com espera média (h); 2D: série de espera e tempo atracado, movimentação mensal (TEUs/t),
  ranking de portos de SC e Sul.
- KPIs: atracações, espera média e p90, tempo atracado médio, movimentação, participação de Itajaí+Navegantes.

## Testes obrigatórios
```ts
// e2e/brasil.spec.ts
test('recorte Itajaí muda o título e o globo', async ({ page }) => {
  await loginAs(page, 'viewer'); await page.goto('/brasil');
  await page.getByLabel('Recorte').selectOption('urf-itajai');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Itajaí/);
  await expect(page.getByRole('img', { name: /Parceiros comerciais/ })).toBeVisible();
});
test('decomposição preço × volume soma a variação total', async ({ page }) => {
  await loginAs(page, 'viewer'); await page.goto('/brasil');
  const row = page.locator('[data-split-row]').first();
  const [total, vol, price] = await Promise.all(['total', 'volume', 'price'].map(k => row.getAttribute(`data-${k}`)));
  expect(Math.abs(Number(total) - Number(vol) - Number(price))).toBeLessThan(1);
});
```
```ts
// e2e/porto.spec.ts
test('compara Itajaí com portos selecionados nas barras 3D e na série', async ({ page }) => { /* seleciona Paranaguá e Itapoá */ });
```
```ts
// src/domain/kpis/hhi.test.ts e volume_price_split.test.ts — vetores H1 e P1 (já no prompt 04; garanta que existem).
```
Inclua `/brasil` e `/porto` em `e2e/a11y.spec.ts` e `e2e/visual/*.spec.ts`.

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(pages): Brazil trade and Itajaí port pages`.
