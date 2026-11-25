---
name: kpi-comex-maritimo
description: Use ao implementar, alterar ou revisar qualquer indicador logístico ou de comércio exterior (OTIF, OTD, pontualidade, lead time, desembaraço, demurrage, detention, free time, HHI, preço por kg). Traz fórmulas, convenções de data e vetores de teste.
---

# KPIs de comércio exterior marítimo

Fonte da verdade: `docs/KPIS.md`. Se precisar mudar uma fórmula, mude o documento **e** os vetores no mesmo commit.

## Como implementar um KPI
1. Crie `src/domain/kpis/<id>.ts` com:
   ```ts
   export const meta = { id: 'otd', name: 'OTD', unit: 'pct', target: 0.95, better: 'higher', refDate: 'promised_date' } as const;
   export function compute(rows: ShipmentRow[], opts: KpiOpts): KpiResult { /* puro, sem I/O */ }
   ```
2. Registre em `src/domain/kpis/registry.ts`.
3. Testes: vetores de `docs/KPIS.md` + bordas (lista vazia → `null`; timestamps faltando; fuso) + propriedade
   (`0 ≤ pct ≤ 1`, custo não decresce com mais dias).
4. Use `localDate(ts)` de `src/domain/time.ts` para qualquer comparação por dia (fuso São Paulo).
5. Demurrage: use `src/domain/demurrage.ts` (`daysUsed`, `excessDays`, `tieredCost`, `freeDaysRemaining`). Nunca
   reimplemente a contagem de dias em outro lugar.

## Armadilhas conhecidas
- Dia da descarga conta como dia 1 (calendário corrido, inclusive feriados) — salvo contrato diferente em `tariff_tiers`.
- Data de referência do período difere por KPI (OTD usa data prometida; demurrage usa fim do uso).
- Média de etapa ignora linhas sem os dois timestamps — não converta faltante em zero.
- Pontualidade do armador compara com o **primeiro** ETA informado (`eta_initial`), não o último.

Vetores em formato JSON para testes parametrizados: `vectors/demurrage.json`.
