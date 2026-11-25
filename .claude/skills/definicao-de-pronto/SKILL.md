---
name: definicao-de-pronto
description: Use antes de declarar qualquer tarefa concluída, abrir PR ou fazer commit final de um prompt. Lista as verificações obrigatórias.
---

# Definição de pronto

Rode e confirme, colando o resumo da saída na resposta:
1. `pnpm lint && pnpm typecheck` sem erros nem avisos novos.
2. `pnpm test --coverage` verde e metas de cobertura atendidas (ver `docs/TESTING.md`).
3. `pnpm test:e2e` das áreas tocadas (ou tudo, se mexeu em layout/shell).
4. Se a UI mudou: `pnpm test:visual`; atualize snapshots só se a mudança é intencional e explique no PR.
5. Nenhum `console.log`, `.only`, `.skip` sem issue, `any` novo, segredo ou dado real sensível nas fixtures.
6. Documentação atualizada (`docs/*.md`, `README.md`, `CLAUDE.md` se mudou comando ou regra).
7. Acessibilidade: navegação por teclado no que foi criado; axe sem violações sérias.
8. Commit em Conventional Commits (`feat(torre): …`, `fix(demurrage): …`, `test(kpis): …`).
9. Resumo final para o usuário: o que foi feito, como testar, o que ficou pendente e por quê.
