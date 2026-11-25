# Prompt 00 — Entender o projeto e planejar (modo de plano, sem código)

Cole no Claude Code com **modo de plano** ativado (Shift+Tab até "plan mode").

---

Você vai construir o **Ylumora Comex Itajaí**, uma torre de controle de comércio exterior marítimo focada no complexo
portuário de Itajaí–Navegantes (SC), com dashboards no visual Ylumora AI e gráficos 3D giratórios.

Leia, nesta ordem, e não escreva código ainda:
1. `CLAUDE.md`
2. `docs/ARCHITECTURE.md`, `docs/KPIS.md`, `docs/DATA_SOURCES.md`, `docs/DESIGN_SYSTEM.md`, `docs/TESTING.md`, `docs/SECURITY.md`, `docs/adr/*`
3. Todas as skills em `.claude/skills/*/SKILL.md`
4. Abra no navegador (ou leia o HTML) `design-reference/comex-itajai-3d.html` e `design-reference/globo-comercio-exterior-3d.html`,
   e leia `design-reference/lite3d.js` (motor 3D de referência).
5. Liste os arquivos de `prompts/` para entender a sequência.

Depois entregue:
- Um resumo de 10 linhas do que entendeu (objetivo, usuários, páginas, fontes, KPIs).
- Dúvidas ou riscos encontrados nos documentos (ex.: campos que precisam ser confirmados nas APIs).
- O plano de execução dos prompts 01 a 21, com estimativa de complexidade (P/M/G) e dependências.
- Os comandos que vai usar para verificar cada etapa.

Critério de aceite: nenhuma alteração em arquivos; plano coerente com a arquitetura e as regras do CLAUDE.md.
