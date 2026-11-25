---
name: novo-kpi
description: Use quando o usuário pedir um indicador novo ou um cartão de KPI novo no dashboard. Gera os arquivos do KPI com teste e registro, e guia a inclusão na interface.
---

# Novo KPI de ponta a ponta

1. Documente a fórmula em `docs/KPIS.md` (tabela certa + pelo menos 2 vetores de teste).
2. Gere o esqueleto: `node .claude/skills/novo-kpi/scripts/scaffold-kpi.mjs <id> "<Nome>" <pct|days|usd|count> <higher|lower>`
   - cria `src/domain/kpis/<id>.ts`, `src/domain/kpis/<id>.test.ts` e registra em `registry.ts`.
3. Implemente `compute()` até os testes passarem (vetores do passo 1).
4. Exponha na API: adicione `<id>` à lista de KPIs de `app/api/kpis/route.ts` (já itera o registry).
5. Interface: adicione `<Kpi id="<id>" />` na faixa da página certa; meta e polaridade vêm do `meta`.
6. E2E: em `e2e/kpis.spec.ts`, cheque que o cartão aparece e muda com o filtro de período.
7. Rode `pnpm test && pnpm test:e2e --grep kpis`.
