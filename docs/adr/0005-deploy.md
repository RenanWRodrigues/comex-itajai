# ADR 0005 — Ambientes, deploy e operação
Status: aceito · 2026-11

## Decisão
Três ambientes publicados na Vercel (região `gru1`, São Paulo), cada um com o seu banco Neon e o seu GitHub
Environment de mesmo nome (secrets separados):

| Ambiente | Deploy | Banco | Dados | Login |
|---|---|---|---|---|
| `preview` | cada pull request | branch do Neon por PR, criado pela integração Neon ↔ Vercel a partir de um branch-base com simulação | simulação determinística (selo "exemplo") | link mágico; `ALLOWED_EMAIL_DOMAINS` do time |
| `staging` | branch `staging` (preview com variáveis próprias) | branch `staging` do Neon | fontes públicas reais (nightly) + Siscomex em **validação**, se configurado | link mágico (Resend) |
| `production` | branch `main` | branch principal do Neon | todas as fontes | link mágico (Resend) |

- O ambiente sai de `APP_ENV` ou, na Vercel, de `VERCEL_ENV` + branch (`src/lib/env.ts`). As variáveis são validadas
  com Zod no build (`scripts/vercel-build.ts`) e na largada do servidor (`src/instrumentation.ts`): falta de variável
  derruba o deploy, nunca vira erro 500 no primeiro acesso.
- Build: `next build` **antes** de migrar (build quebrado não toca no banco); depois `db:migrate` com trava para
  migração destrutiva (`src/db/migrationGuard.ts`), que só passa com aprovação por nome em
  `ALLOW_DESTRUCTIVE_MIGRATIONS`. Em preview, banco vazio recebe a simulação; staging e produção nunca.
- Primeira carga: `pnpm bootstrap:prod` (idempotente).
- Agendamento continua no GitHub Actions (ADR 0003), com `environment:` em cada job: o cron usa `production`, a
  execução manual escolhe; "Rodar agora" em `/fontes` dispara o ambiente do próprio deploy e não existe em preview.
- Observabilidade: logs JSON (Vercel/Actions) + `ingestion_runs` e `/fontes` + alerta no Teams (`pnpm job:ops`, a
  cada hora) quando uma ingestão falha 2× seguidas ou uma fonte passa do SLA.
- Backups: point-in-time do Neon + export semanal criptografado das tabelas operacionais (`backup.yml`).

## Por que não PGlite no preview (desvio do prompt 21)
O prompt pedia "preview com PGlite + seed". Na Vercel cada instância de função tem a sua memória e o seu `/tmp`:
com PGlite cada instância teria um banco diferente — o link mágico gravado numa instância não existiria na outra, e
a sessão criada no login sumiria no próximo acesso. Um branch do Neon por PR mantém a ideia (banco descartável, só
simulação, nenhum dado real) com um único banco compartilhado. PGlite continua em desenvolvimento, testes e
Lighthouse, como no ADR 0001. Nenhuma troca de stack: Neon já é o banco de produção.

## Consequências
- O branch-base dos previews no Neon **não** pode ser derivado de produção (traria dados reais para PRs): crie-o
  vazio e deixe o build carregar a simulação (RUNBOOK §6).
- Alertas sem estado (janela de 1 h) podem, raramente, perder ou repetir um aviso se o GitHub atrasar muito o cron;
  `/fontes` e `pnpm job:freshness` continuam sendo a fonte da verdade.
