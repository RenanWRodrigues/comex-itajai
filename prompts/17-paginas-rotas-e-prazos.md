# Prompt 17 — Páginas "Rotas e armadores" (/rotas) e "Prazos e desembaraço" (/prazos)

## /rotas
- Globo 3D em tela larga com todas as rotas; clique numa coluna filtra a página por porto (estado na URL).
- KPIs: pontualidade do armador, desvio médio de trânsito, taxa de rolagem, TEUs.
- 2D: matriz armador × rota (OTD, cor semântica), ranking de armadores, distribuição do desvio de trânsito (histograma),
  tabela de navios atrasados (ETA inicial × ATA).

## /prazos
- **Superfície 3D** etapa × semana × dias médios (mostra onde e quando o prazo "incha").
- 2D: barras por etapa (com p90), canais de parametrização com tempo por canal, Gantt de um embarque selecionado,
  tabela dos 20 embarques com maior lead time e a etapa responsável.
- KPIs: lead time, desembaraço, % canal verde, tempo médio no vermelho, dwell time.

## Testes obrigatórios
```ts
// e2e/rotas.spec.ts
test('clicar na coluna de um porto filtra a página', async ({ page }) => {
  await loginAs(page, 'viewer'); await page.goto('/rotas?static=1');
  await page.getByRole('button', { name: /Filtrar por Xangai/ }).click(); // botão acessível espelhando a coluna do globo
  await expect(page).toHaveURL(/port=CNSHA/);
  await expect(page.getByRole('table', { name: /Navios atrasados/ })).toContainText('Xangai');
});
```
```ts
// e2e/prazos.spec.ts
test('selecionar embarque abre o Gantt com a etapa atrasada destacada', async ({ page }) => { /* clique na 1ª linha da tabela */ });
test('superfície 3D tem tabela equivalente acessível', async ({ page }) => { /* role=table name=/Etapas por semana/ */ });
```
```ts
// src/domain/kpis/stage_breakdown.test.ts — etapa sem timestamp não entra na média (docs/KPIS.md)
it('ignora etapa sem timestamps em vez de contar zero', () => { /* 2 embarques, 1 sem channel_at → média da parametrização usa só 1 */ });
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(pages): routes/carriers and lead time/clearance pages`.
