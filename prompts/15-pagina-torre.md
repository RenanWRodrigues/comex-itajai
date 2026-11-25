# Prompt 15 — Página "Torre de controle" (/)

## Objetivo
Reproduzir em produção a página de `design-reference/comex-itajai-3d.html`, agora com dados do banco e filtros reais.

## Leia antes
Skills `ylumora-design` e `motor-3d`; o HTML de referência inteiro (estrutura, textos, estados).

## Layout (de cima para baixo)
1. `DashboardShell`: logo, "Comex Marítimo · Itajaí–Navegantes", **título-achado** (`buildHeadline`) e lede com a pior rota.
2. Filtros: fluxo (Todos/Importação/Exportação), período (30/90/180 dias), armador; estado na URL (`?flow=&period=&carrier=`).
3. Faixa de 8 KPIs: OTIF, OTD, pontualidade do armador, lead time, desembaraço (importação), demurrage (US$ e R$), contêineres em risco, volume TEUs.
4. Linha 1: **Globo 3D** de rotas a partir de Itajaí (cor = OTD da rota, espessura = TEUs, colunas por porto, tooltip) + tabela "Desempenho por rota".
5. Linha 2: **Barras 3D** de demurrage (armador × mês) + tabela "Alertas de free time".
6. Linha 3: etapas do lead time, canais de parametrização, quadro de integrações (status vindo de `/api/health`).
7. "Definições dos indicadores" (details) e rodapé com selo de fonte (exemplo/ao vivo).

## Comportamento
- Server Component busca o estado inicial; filtros no cliente chamam `/api/*` e atualizam tudo (inclusive 3D sem recriar o canvas).
- Selo "exemplo" quando `source='sim'` predominar nos dados exibidos.
- `?static=1` para screenshots.

## Testes obrigatórios
```ts
// e2e/torre.spec.ts
import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => { await loginAs(page, 'viewer'); await page.goto('/'); });
test('mostra os 8 KPIs e o título-achado coerente com o OTIF', async ({ page }) => {
  await expect(page.locator('[data-kpi]')).toHaveCount(8);
  const otif = await page.locator('[data-kpi="otif"] [data-value]').innerText();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(otif);
});
test('filtro de importação recalcula KPIs e esconde exportação', async ({ page }) => {
  const before = await page.locator('[data-kpi="otd"] [data-value]').innerText();
  await page.getByRole('button', { name: 'Importação' }).click();
  await expect(page).toHaveURL(/flow=import/);
  await expect(page.locator('[data-kpi="otd"] [data-value]')).not.toHaveText(before);
});
test('alertas ficam vazios com mensagem na exportação', async ({ page }) => {
  await page.getByRole('button', { name: 'Exportação' }).click();
  await expect(page.getByText(/valem para a importação/)).toBeVisible();
});
test('globo e barras 3D renderizam e têm tabela equivalente', async ({ page }) => {
  await expect(page.getByRole('img', { name: /Rotas marítimas de Itajaí/ })).toBeVisible();
  await expect(page.getByRole('table', { name: /Desempenho por rota/ })).toBeVisible();
});
test('pausar interrompe a rotação', async ({ page }) => {
  await page.getByRole('button', { name: 'Pausar' }).first().click();
  await expect(page.getByRole('button', { name: 'Girar' }).first()).toBeVisible();
});
```
```ts
// e2e/visual/torre.spec.ts — screenshot fullPage em 1440 e 390 px com ?static=1 (dados do seed fixo).
// e2e/a11y.spec.ts — acrescente '/'.
```

## Critérios de aceite
Lado a lado com o HTML de referência: mesma estrutura e visual; números vêm do banco; nenhum erro de console.

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(torre): control tower page with 3D globe and demurrage bars`.
