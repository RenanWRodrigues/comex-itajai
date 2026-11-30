# Ylumora Comex Itajaí

Torre de controle de comércio exterior marítimo do complexo portuário **Itajaí–Navegantes (SC)**. Une estatísticas
públicas (Comex Stat, ANTAQ, Banco Central) aos dados operacionais da empresa (embarques, contêineres, eventos,
faturas de demurrage e o Portal Único Siscomex) e mostra tudo em painéis com a identidade visual Ylumora AI, gráficos
3D giratórios e, ao lado de cada 3D, a tabela com os valores exatos.

![Torre de controle](docs/img/torre.png)

## O que tem
| Página | Para que serve |
|---|---|
| `/` Torre de controle | OTIF, OTD, pontualidade, lead time, desembaraço, demurrage, contêineres em risco; globo de rotas e barras 3D de demurrage |
| `/brasil` | Importação e exportação de Brasil, SC e Itajaí (Comex Stat): países, produtos, preço × volume |
| `/porto` | Atracações e espera para atracar em Itajaí × outros portos (ANTAQ) |
| `/rotas` | Trânsito real × contratado por rota e armador, rolagens |
| `/prazos` | Onde o prazo porta a porta é consumido (Gantt por embarque, superfície 3D) |
| `/demurrage` | Custos por armador, alertas de free time (CSV), conferência de faturas, simulador de free time |
| `/fontes` | Frescor de cada fonte contra o SLA, últimas execuções, erros e "rodar agora" (admin) |
| `/admin/importar` | Importação de CSV validada linha a linha (admin) |

Todo dado simulado aparece com o selo **exemplo** e usa armadores e terminais fictícios; portos e rotas são reais.

| Rotas | Demurrage | Fontes |
|---|---|---|
| ![Rotas](docs/img/rotas.png) | ![Demurrage](docs/img/demurrage.png) | ![Fontes](docs/img/fontes.png) |

## Como rodar
Pré-requisitos: Node 22+ (testado no 24), pnpm 10 (`corepack enable`), Git. Docker só para os testes visuais.

```bash
pnpm install
pnpm dev                 # http://localhost:3000 — PGlite local (.data/dev) com dados simulados
```
Sem `DATABASE_URL` o app usa o PGlite em `.data/dev`, aplica as migrações e carrega a simulação determinística na
primeira consulta. Para entrar em desenvolvimento:
- **atalho:** http://localhost:3000/api/dev/login?role=admin (ou `role=viewer`) — só fora de produção;
- **link mágico:** http://localhost:3000/login com um e-mail de `ALLOWED_EMAIL_DOMAINS`; sem `AUTH_RESEND_KEY` o link
  aparece no terminal do `pnpm dev`.

Dados públicos reais: `pnpm ingest --source=comexstat` (Comex Stat) e `pnpm ingest --source=bcb` (PTAX). A ANTAQ está
fora do ar desde 23/06/2026 (`/porto` explica e mostra o estado vazio).

### Variáveis de ambiente (só no servidor)
| Variável | Para quê |
|---|---|
| `DATABASE_URL` | Postgres (Neon) em produção; `pglite://pasta` ou `pglite://memory` fora dela |
| `AUTH_SECRET` | Obrigatória em produção (Auth.js) |
| `AUTH_RESEND_KEY`, `AUTH_EMAIL_FROM` | Envio do link de acesso |
| `ALLOWED_EMAIL_DOMAINS` | Domínios que podem entrar (vazio = ninguém) |
| `ALLOWED_EMAILS` | E-mails exatos que também podem entrar (ex.: um Gmail), sem liberar o domínio inteiro |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Opcional: botão "Entrar com Google" (mesmas listas de acesso; RUNBOOK §6) |
| `ADMIN_EMAILS` | E-mails que viram administradores no primeiro login |
| `API_RATE_LIMIT` | Consultas por minuto por usuário na API (padrão 240) |
| `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPOSITORY`, `GITHUB_DISPATCH_REF` | "Rodar agora" em `/fontes` |
| `SISCOMEX_*` | Portal Único (veja abaixo) |
| `RESEND_API_KEY`, `ALERT_EMAIL_*`, `TEAMS_WEBHOOK_URL` | Alertas de free time e de operação (no GitHub Actions) |
| `APP_ENV`, `STAGING_BRANCH` | Ambiente (`development`, `preview`, `staging`, `production`); na Vercel é deduzido sozinho |
| `ALLOW_DESTRUCTIVE_MIGRATIONS` | Aprova pelo nome uma migração destrutiva no deploy (apague depois) |
| `BACKUP_PASSPHRASE`, `SMOKE_SESSION_TOKEN`, `VERCEL_AUTOMATION_BYPASS_SECRET` | Backup semanal e smoke pós-deploy (GitHub Environments) |

Em produção o servidor não sobe com variável faltando: o build e a largada listam o que falta (`src/lib/env.ts`).

Detalhes e regras de segredo: [`docs/SECURITY.md`](docs/SECURITY.md).

## Como importar CSV
1. Entre como administrador e abra **Importar** no menu (`/admin/importar`).
2. Baixe o modelo do tipo de arquivo (embarques, contêineres, eventos ou faturas) — os mesmos de `data/templates/`:
   separador `;`, decimal com vírgula, datas `dd/MM/aaaa HH:mm` (horário de Brasília).
3. Envie o arquivo (até 10 MB). A prévia mostra cada linha com erro, o motivo em português e quantas linhas são válidas.
4. Confirme: só as linhas válidas são gravadas, tudo numa transação. A importação aparece em `/fontes` (CSV).

Contêineres são validados pelo dígito ISO 6346; textos que começam com `=`, `+`, `-` ou `@` são neutralizados para
nunca virarem fórmula numa planilha.

## Como configurar o Siscomex (Portal Único)
O conector consulta **DUIMPs** no perfil `IMPEXP`, com certificado e-CNPJ (mTLS). Até ser ligado, usa um portal
simulado só sobre declarações simuladas.
1. No servidor que roda a ingestão (GitHub Actions), cadastre os *secrets*:
   `SISCOMEX_PFX_BASE64` (o `.pfx` em base64) e `SISCOMEX_PFX_PASSWORD`. O certificado nunca vai para o repositório,
   para disco persistente nem para o navegador.
2. Variáveis: `SISCOMEX_ENABLED=true`, `SISCOMEX_ROLE_TYPE=IMPEXP` (padrão) e, para começar, o ambiente de **validação**
   (padrão de `SISCOMEX_BASE_URL`). Produção exige também `SISCOMEX_ALLOW_PRODUCTION=true`.
3. Rode `pnpm ingest --source=siscomex` uma vez e confira `/fontes`. O agendamento (`.github/workflows/ingest.yml`)
   consulta a cada 30 min em dias úteis, nunca autentica com menos de 60 s de intervalo e reutiliza o token.

Regras completas: [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md) §4. Quando algo falhar: [`docs/RUNBOOK.md`](docs/RUNBOOK.md).

## Deploy
Vercel (região São Paulo) + Neon, com três ambientes — `preview` (cada PR, dados simulados), `staging` (branch
`staging`, fontes públicas reais) e `production` (`main`). O build (`pnpm vercel-build`) valida as variáveis, roda
`next build` e só então aplica as migrações, travando as destrutivas. Passo a passo, primeira carga
(`pnpm bootstrap:prod`) e checklist de go-live: [`docs/RUNBOOK.md`](docs/RUNBOOK.md) §6–7; decisões em
[`docs/adr/0005-deploy.md`](docs/adr/0005-deploy.md).

```bash
pnpm bootstrap:prod      # primeira carga de um banco novo (migrações, portos/rotas, 36 meses de Comex Stat, 3 anos de PTAX)
pnpm job:ops             # alertas de operação no Teams (ingestão falhou 2× seguidas, fonte fora do SLA)
pnpm test:smoke          # smoke contra um deploy (PLAYWRIGHT_BASE_URL + SMOKE_SESSION_TOKEN)
```

## Testes e qualidade
```bash
pnpm lint && pnpm typecheck
pnpm test                # unitários, componentes e integração (Vitest + PGlite)
pnpm test:e2e            # Playwright (desktop e celular), inclui axe e navegação por teclado
pnpm test:visual         # screenshots em Linux via Docker
pnpm build && pnpm test:bundle   # procura segredos no JavaScript enviado ao navegador
pnpm test:perf           # Lighthouse CI no build de produção (Performance ≥ 85, LCP < 2,5 s, CLS < 0,05, JS < 250 KB)
pnpm audit --audit-level=high
```
Pirâmide de testes, metas de cobertura e como testar o 3D: [`docs/TESTING.md`](docs/TESTING.md).

## Documentação
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — camadas, fluxo de dados, modelo de dados, páginas
- [`docs/KPIS.md`](docs/KPIS.md) — fórmulas e vetores de teste dos 25 indicadores
- [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md) — endpoints, limites e regras de cada fonte
- [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) — tokens, fundo espacial, componentes, regras do 3D
- [`docs/SECURITY.md`](docs/SECURITY.md) — acesso, segredos, cabeçalhos, LGPD
- [`docs/RUNBOOK.md`](docs/RUNBOOK.md) — fonte falhou, reprocessar, certificado, migrações e backups, deploy, go-live
- [`docs/adr/`](docs/adr) — decisões de arquitetura

## Como este repositório foi construído
O projeto foi construído com o Claude Code a partir de prompts numerados em `prompts/` (00 a 21), executados em ordem,
cada um com testes e critérios de aceite. `CLAUDE.md` guarda as regras que valem em toda sessão; `.claude/` traz as
skills, comandos e agentes usados. O prompt 08 (ANTAQ) está adiado até a ANTAQ voltar a publicar os dados abertos.
