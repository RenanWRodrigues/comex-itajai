# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Ylumora Comex Itajaí

> **Estado atual:** prompts 00–07 e 09–21 concluídos (esqueleto, testes, design system em `/_design`, motor 3D em `/_3d`,
> domínio e os 25 KPIs em `src/domain`, banco + repositórios + simulação em `src/db`, cliente HTTP + logger + fixtures
> + executor de ingestão, conectores Comex Stat, Banco Central e Siscomex, importação de CSV, agendamento em
> `.github/workflows/ingest.yml`, qualidade de dados, frescor e alertas de free time em `src/jobs`, API interna em
> `src/app/api` — KPIs com tom, rotas do globo, demurrage, etapas, Comex Stat, escalas e `/api/health` — e gráficos
> 2D SVG + tabela ordenável em `src/components/charts`, com catálogo em `/_design` — e a torre de controle em `/`
> com dados do banco, filtros na URL, globo e barras 3D; `/brasil` com Comex Stat real e `/porto` à espera da ANTAQ; `/rotas`, `/prazos` e `/demurrage` com simulador de free time e CSV de alertas; login por e-mail (Auth.js), papéis, menu e `/fontes`;
> CSP com nonce, cabeçalhos de segurança, limite de consultas por usuário, axe e teclado em todas as páginas,
> Lighthouse CI e varredura de segredos no bundle; README do produto e `docs/RUNBOOK.md`; deploy Vercel `gru1` + Neon
> com preview/staging/produção, variáveis validadas em `src/lib/env.ts`, trava de migração destrutiva,
> `pnpm bootstrap:prod`, alertas de operação no Teams, backup semanal criptografado e smoke pós-deploy — ADR 0005).
> `pnpm ingest --source=comexstat|bcb` funciona; Siscomex roda simulado por padrão (real só pelo usuário, com
> certificado, na validação). Importação de CSV em `/admin/importar` (só admin). Tudo exige sessão do Auth.js, menos
> `/login` e `/api/health`.
> **Prompt 08 (ANTAQ) adiado**: o download da ANTAQ está fora do ar desde 23/06/2026 (docs/DATA_SOURCES.md §2).
> Próximo: publicar (RUNBOOK §6–7: repositório, Neon, Vercel, secrets) e o prompt 08 quando a ANTAQ voltar.

Torre de controle de comércio exterior marítimo com foco no complexo portuário de Itajaí–Navegantes (SC).
Une estatísticas públicas (Comex Stat, ANTAQ, Banco Central) a dados operacionais da empresa (ERP/TMS, armadores,
Portal Único Siscomex) e mostra tudo em dashboards com a identidade visual Ylumora AI e gráficos 3D giratórios.

Leia antes de qualquer tarefa: `docs/ARCHITECTURE.md`, `docs/KPIS.md`, `docs/DATA_SOURCES.md`, `docs/DESIGN_SYSTEM.md`, `docs/TESTING.md`, `docs/SECURITY.md`
(operação: `docs/RUNBOOK.md`).
Os prompts de construção estão em `prompts/` e devem ser executados em ordem numérica.

## Stack (decidida em docs/adr — não troque sem um novo ADR)
- Next.js 15 (App Router) + React 19 + TypeScript `strict` + pnpm
- PostgreSQL (Neon em produção) + Drizzle ORM; PGlite em testes e desenvolvimento local
- Zod para validar tudo que entra (APIs, CSV, formulários); date-fns + date-fns-tz (fuso `America/Sao_Paulo`)
- Gráficos 2D: componentes SVG próprios com d3-scale/d3-shape/d3-array
- Gráficos 3D: motor próprio `src/lib/lite3d` (canvas 2D, sem WebGL) portado de `design-reference/lite3d.js`
- Mapa-múndi: pacote `world-atlas` (TopoJSON 110m) + `topojson-client`, servido como asset local
- Testes: Vitest, Testing Library, MSW 2, fast-check, Playwright + @axe-core/playwright
- Agendamento: GitHub Actions (cron) chamando `pnpm ingest`; Vercel para a aplicação

## Comandos
```bash
pnpm dev                 # app em http://localhost:3000 (PGlite + dados simulados)
pnpm lint && pnpm typecheck
pnpm test                # unitários + integração (Vitest)
pnpm test:watch
pnpm vitest run src/domain/kpis/otd.test.ts    # um arquivo
pnpm vitest run -t "demurrage"                 # testes pelo nome
pnpm playwright test e2e/demurrage.spec.ts     # um e2e
pnpm test:e2e            # Playwright (sobe o app sozinho)
pnpm test:visual         # screenshots em Linux: via Docker no Windows/macOS (Docker Desktop ligado), direto no CI
pnpm test:live           # contratos contra as APIs reais (só manual ou nightly; precisa de rede)
pnpm build && pnpm test:bundle   # nenhum segredo no JavaScript do cliente
pnpm test:perf [--skip-build]    # Lighthouse CI no build de produção (orçamentos em lighthouserc.js)
pnpm db:generate && pnpm db:migrate   # migrações em drizzle/; sem DATABASE_URL usa PGlite em .data/dev
pnpm seed:sim            # dados simulados determinísticos (semente 20261124); Postgres remoto só com --allow-remote
pnpm db:prune --dry-run  # retenção LGPD (DATA_RETENTION_MONTHS, padrão 60); sem --dry-run apaga
# login: http://localhost:3000/login (link mágico; sem AUTH_RESEND_KEY o link sai no terminal do servidor)
# atalho de desenvolvimento: http://localhost:3000/api/dev/login?role=admin&next=/admin/importar (nunca em produção)
# variáveis de acesso: AUTH_SECRET, AUTH_RESEND_KEY, AUTH_EMAIL_FROM, ALLOWED_EMAIL_DOMAINS, ALLOWED_EMAILS, ADMIN_EMAILS,
# AUTH_GOOGLE_ID/AUTH_GOOGLE_SECRET (opcional: "Entrar com Google");
# "rodar agora" em /fontes: GITHUB_DISPATCH_TOKEN, GITHUB_REPOSITORY, GITHUB_DISPATCH_REF; APP_NOW=<ISO> fixa o relógio fora de produção
pnpm ingest --source=comexstat|antaq|bcb|siscomex|all [--force]   # --force: Comex Stat mesmo sem atualização nova
pnpm job:quality         # regras de qualidade + frescor → data_quality_issues
pnpm job:alerts          # alertas de free time (e-mail Resend / Teams; sem canal configurado só registra no log)
pnpm job:freshness       # frescor de cada fonte (sai com 1 se alguma atrasou)
pnpm fixtures:record --source=<fonte>   # grava respostas reais em tests/fixtures (revise antes de commitar)
pnpm job:ops             # alertas de operação no Teams (2 falhas seguidas, fonte fora do SLA)
pnpm bootstrap:prod      # primeira carga de staging/produção (idempotente; precisa de rede e DATABASE_URL)
pnpm vercel-build        # build da Vercel: valida env → next build → migra (trava destrutiva; ALLOW_DESTRUCTIVE_MIGRATIONS=<tag>)
pnpm test:smoke          # smoke contra um deploy: PLAYWRIGHT_BASE_URL + SMOKE_SESSION_TOKEN (pnpm -s smoke:session)
```

## Estrutura
```
src/
  app/                    rotas (dashboards em app/(dash)/*, API em app/api/*)
  components/ui/          design system Ylumora (Card, Kpi, Pill, SegmentedControl, Sky, Logo…)
  components/charts/      gráficos 2D SVG
  components/charts3d/    wrappers React do motor 3D (Globe, Bars3D, Surface3D)
  lib/lite3d/             motor 3D puro (sem React, sem DOM nos cálculos)
  lib/http/               cliente HTTP com retry, rate limit, cache e timeout
  connectors/<fonte>/     um conector por fonte: client.ts, schema.ts, map.ts, *.test.ts
  domain/                 tipos, regras e KPIs puros (sem I/O)
  domain/kpis/            um arquivo por KPI + registry.ts
  db/                     schema Drizzle, migrações, repositórios
  jobs/                   ingestão, qualidade de dados, alertas
tests/fixtures/           respostas gravadas das APIs (sem dados sensíveis)
e2e/                      Playwright (funcional, visual, a11y)
```

## Fluxo de dados e camadas
Fontes → `connectors/<fonte>` (fetch → Zod → map) → `jobs` (ingestão + regras de qualidade, grava `ingestion_runs`)
→ PostgreSQL → `db/queries` ou `app/api` → `domain/kpis` (sobre linhas já filtradas) → dashboards → `lib/lite3d`.
Ingestão roda fora do request (GitHub Actions cron → `pnpm ingest`); páginas são Server Components.

Dependências permitidas (verificadas por `tests/architecture.test.ts` com dependency-cruiser — o teste quebra se violar):
- `domain` → só libs puras (date-fns, zod); sem I/O, React ou banco
- `connectors` → `lib/http`, tipos de `domain`; nunca banco nem React
- `db` → drizzle, `domain`; nunca `connectors`
- `jobs` → `connectors`, `db`, `domain`; nunca React
- `app/api` → `db`, `domain`; não chama conectores (exceto rotas de saúde)
- UI → API/`domain` (formatadores); nunca segredos nem APIs externas
- `lib/lite3d` → nada (matemática + canvas)

`.claude/settings.json` bloqueia leitura de `.env*`/`*.pfx`/`*.p12` e `pnpm ingest --source=siscomex` — rode a
ingestão do Siscomex só com fixtures/MSW, nunca contra o portal real.

## Regras inegociáveis
1. **Toda funcionalidade nasce com teste.** Escreva o teste primeiro quando a regra for de negócio (KPIs, demurrage, datas).
   Nenhuma tarefa está pronta com teste falhando, pulado (`.skip`) ou com cobertura de `src/domain` abaixo de 90%.
2. **KPIs são funções puras** em `src/domain/kpis`, com fórmula documentada em `docs/KPIS.md` e vetores de teste
   copiados de lá. Nunca calcule KPI dentro de componente ou rota.
3. **Nada de segredo no repositório nem no cliente.** Certificado e-CNPJ (.pfx), senhas e tokens só em variáveis de
   ambiente do servidor. Nunca leia nem imprima `.env*` ou `*.pfx`. Chamadas a APIs externas só no servidor.
4. **Datas** sempre em `America/Sao_Paulo`; armazene `timestamptz`. Dias de demurrage são dias corridos.
5. **Dinheiro** em centavos inteiros (`bigint`) por moeda; conversão US$→R$ pela PTAX de venda do dia (BCB).
6. **Dados simulados** sempre identificados na interface (selo "exemplo") e nunca com nomes reais de armadores ou
   terminais. Portos e rotas podem ser reais.
7. **Respeite os limites das APIs**: Comex Stat devolve 429 e pede 10 s; Portal Único exige ≥ 60 s entre
   autenticações e o token vale 60 min (reutilize). Veja `docs/DATA_SOURCES.md`.
8. **Design**: só tokens de `src/components/ui/tokens.ts`. Fundo espacial Ylumora em todas as páginas de dashboard.
   Todo gráfico 3D tem ao lado uma leitura 2D/tabela com os valores exatos e funciona sem WebGL.
9. **Acessibilidade**: contraste AA, foco visível, alvos ≥ 44 px, `prefers-reduced-motion` desliga rotação e
   animações, canvas 3D com `aria-label` e tabela equivalente.
10. **Idioma**: interface e documentação em português do Brasil; código, nomes de arquivos e commits em inglês.

## Definição de pronto (checklist rápido — detalhes na skill `definicao-de-pronto`)
- [ ] `pnpm lint && pnpm typecheck && pnpm test` verdes; e2e da área alterada verde
- [ ] testes novos cobrindo caminho feliz, bordas e erro
- [ ] docs atualizadas (KPIS.md, DATA_SOURCES.md ou ARCHITECTURE.md quando aplicável)
- [ ] screenshot visual revisado quando a UI mudou (`pnpm test:visual --update-snapshots` só com justificativa no PR)
- [ ] commit no padrão Conventional Commits

## Como trabalhar neste repositório
- Comece tarefas grandes em modo de plano; liste arquivos que vai criar e os testes antes de codar.
- Use as skills em `.claude/skills/` (design, motor 3D, KPIs, conectores, testes, Siscomex).
- Prefira mudanças pequenas e verificáveis; rode os testes da área a cada passo.
- Se uma API real divergir do documentado, **pare**, grave a fixture, atualize o schema Zod e o `DATA_SOURCES.md`.
