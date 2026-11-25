# Prompt 18 — Página "Demurrage e alertas" (/demurrage)

## Objetivo
Dar à operação a visão de custo, causa e prevenção de demurrage e detention.

## Layout
- Título-achado (ex.: "US$ 82 mil em demurrage em 90 dias; Armador C concentra 31%").
- KPIs: custo D&D (US$ e R$), dias excedentes, incidência, custo por TEU, uso do free time, contêineres em risco.
- **Barras 3D** armador × mês (custo) com alternância Demurrage | Detention | Total.
- Tabela de **alertas** (dias restantes com semáforo, custo por dia, armador, terminal, embarque) com exportação CSV
  (via capability de download do servidor: rota `/api/demurrage/alerts.csv`).
- Faturas: lista com status (aberta/paga/contestada) e **divergência faturado × calculado** (destacar > 1 dia).
- **Simulador de free time**: escolher armador e dias de free time negociados → recalcula o custo do período (puro, no cliente,
  usando `domain/demurrage`).

## Testes obrigatórios
```ts
// src/domain/simulator.test.ts
import { simulateFreeTime } from './simulator';
it('mais free time nunca aumenta o custo', () => {
  const base = simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 7 });
  const more = simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 10 });
  expect(more.cost_cents).toBeLessThanOrEqual(base.cost_cents);
});
it('reproduz o custo atual quando o free time é o do contrato', () => { /* igual ao dd_cost do período */ });
```
```ts
// e2e/demurrage.spec.ts
test('alternar Detention muda as barras 3D e o total', async ({ page }) => { /* captura data-total antes/depois */ });
test('baixa CSV de alertas com cabeçalho em pt-BR', async ({ page }) => {
  await loginAs(page, 'viewer'); await page.goto('/demurrage');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Baixar alertas/ }).click()]);
  expect(await dl.suggestedFilename()).toMatch(/alertas-free-time-\d{4}-\d{2}-\d{2}\.csv/);
});
test('fatura divergente aparece destacada', async ({ page }) => { /* linha com data-divergent="true" */ });
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(demurrage): costs, alerts, invoices and free-time simulator`.
