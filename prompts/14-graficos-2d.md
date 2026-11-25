# Prompt 14 — Gráficos 2D (SVG) e tabelas

## Objetivo
Componentes de leitura exata que acompanham cada 3D, no visual Ylumora.

## Tarefas
`src/components/charts/`: `LineChart` (série temporal, marcação de evento, linha de meta, tooltip, base 100 opcional),
`BarList` (ranking horizontal com rótulo e valor), `StackedBar` (canais), `StageBars` (etapas do lead time),
`Gantt` (linha do tempo de um embarque por etapa, destacando etapa que estourou), `Sparkline`, `DonutLite` (só para
participação com ≤ 4 fatias), `DataTable` (ordenável, números à direita, modo empilhado no celular).
Regras: tamanho real via `ResizeObserver`; abaixo de 520 px menos ticks; tooltip dentro da área; `role="img"` + `aria-label`
com resumo; cores pela semântica; sem bibliotecas de gráficos prontas (só d3-scale/shape/array).

## Testes obrigatórios
```tsx
// src/components/charts/LineChart.test.tsx
import { render, screen } from '@testing-library/react';
import { LineChart } from './LineChart';
it('desenha uma linha por série e descreve o gráfico', () => {
  render(<LineChart label="Dólar × DXY" series={[{ name: 'USD/BRL', points: [['2026-10-01', 5.2], ['2026-11-01', 5.6]] }]} />);
  expect(screen.getByRole('img', { name: /Dólar × DXY/ })).toBeInTheDocument();
  expect(document.querySelectorAll('path[data-series]')).toHaveLength(1);
});
it('mostra estado vazio quando não há pontos', () => { render(<LineChart label="x" series={[]} />); expect(screen.getByText(/sem dados/i)).toBeInTheDocument(); });
```
```tsx
// src/components/charts/Gantt.test.tsx
it('marca a etapa que passou do prazo', () => { /* etapa com duration > sla recebe data-late="true" */ });
```
```tsx
// src/components/charts/DataTable.test.tsx
it('ordena por coluna numérica e mantém alinhamento à direita', async () => { /* clique no cabeçalho TEUs */ });
```
```ts
// e2e/visual/charts.spec.ts — /_design?static=1 com todos os gráficos; screenshot 1440 e 390 px.
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(charts): SVG charts and data table`.
