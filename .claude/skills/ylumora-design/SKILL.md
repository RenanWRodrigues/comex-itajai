---
name: ylumora-design
description: Use ao criar ou alterar qualquer página, componente visual, cor, tipografia ou fundo dos dashboards. Garante o visual Ylumora AI (fundo espacial, vidro, gradientes ciano-violeta-rosa) e a semântica de cores das metas.
---

# Design Ylumora

1. Leia `docs/DESIGN_SYSTEM.md` e abra `design-reference/comex-itajai-3d.html` no navegador para ver o alvo.
2. Use só tokens de `src/components/ui/tokens.ts` (cores, raios, sombras, gradientes). Proibido hex solto em componente.
3. Toda página de dashboard é envolvida por `<DashboardShell>` que já inclui `<Sky />`, logo, título-achado e filtros.
4. Semântica: `good` = ciano, `warn` = violeta, `bad` = rosa, `ref` = dourado. Nunca só cor — sempre texto junto.
5. Títulos: Inter 800 com no máximo **uma** palavra/numero em `--grad-title`.
6. Cartões: `<Card>` com vidro; título 17 px 700 + subtítulo 13 px `--dim`.
7. Números: formatadores de `src/domain/format.ts` (`fmtPct`, `fmtUsd`, `fmtBrl`, `fmtDays`, `fmtInt`) — pt-BR.
8. Estados: todo cartão de dados tem `loading` (Skeleton), `empty` (texto explicando o filtro) e `error` (mensagem + tentar de novo).
9. Responsivo: teste 1440, 1080, 768 e 390 px. Nada pode alargar a página em 360 px.
10. Movimento: uma animação por elemento, desligada em `prefers-reduced-motion`.

## Checklist de revisão visual
- [ ] Fundo espacial visível nas bordas, cartões translúcidos legíveis (contraste AA)
- [ ] Achado no título bate com o KPI exibido
- [ ] Selo "exemplo" quando o dado é simulado; "referência" quando é estático
- [ ] Screenshot atualizado em `e2e/visual` com justificativa
