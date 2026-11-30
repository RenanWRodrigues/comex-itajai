# Arquitetura

## Visão geral

```mermaid
flowchart LR
  subgraph Fontes
    CS[Comex Stat MDIC<br/>POST /general /cities]
    AN[ANTAQ<br/>base do Estatístico Aquaviário]
    BC[Banco Central<br/>PTAX Olinda + SGS]
    PU[Portal Único Siscomex<br/>DUIMP · DU-E · carga<br/>mTLS + e-CNPJ]
    ERP[ERP / TMS / armadores<br/>CSV ou API]
  end
  subgraph Ingestão["jobs (Node, servidor)"]
    C1[connectors/*<br/>fetch → Zod → map]
    Q[qualidade de dados<br/>regras + frescor]
    J[ingestion_runs]
  end
  DB[(PostgreSQL<br/>Drizzle)]
  subgraph App["Next.js (Vercel)"]
    API[app/api/*<br/>consultas + cache]
    DOM[domain/kpis<br/>funções puras]
    UI[dashboards<br/>tema Ylumora]
    L3D[lib/lite3d<br/>Globo · Barras · Superfície]
  end
  GHA[GitHub Actions cron] --> Ingestão
  CS & AN & BC & PU & ERP --> C1 --> Q --> DB
  C1 --> J --> DB
  DB --> API --> DOM --> UI
  UI --> L3D
  Q -->|alertas free time| ALR[E-mail / Teams]
```

### Camadas e responsabilidades
| Camada | Pasta | Pode depender de | Não pode |
|---|---|---|---|
| Domínio | `src/domain` | nada além de libs puras (date-fns, zod) | I/O, React, banco |
| Conectores | `src/connectors/*` | `lib/http`, `domain` (tipos) | banco, React |
| Persistência | `src/db` | drizzle, `domain` | conectores |
| Jobs | `src/jobs` | conectores, db, domain | React |
| API | `src/app/api` | db, domain | conectores (exceto rotas de saúde) |
| UI | `src/app/(dash)`, `src/components` | API (fetch server-side), domain (formatadores) | segredos, chamadas a APIs externas |
| 3D | `src/lib/lite3d` | só `topojson-client` (mapa); resto é matemática + canvas | React, rede externa, outras camadas; cores chegam por `theme` (tokens) |

Regra verificada por teste de arquitetura (`tests/architecture.test.ts`, ver prompt 01) com `dependency-cruiser`.

## Fluxo de dados
1. **Ingestão agendada** (`.github/workflows/ingest.yml` → `pnpm ingest --source=…`; cron em UTC, horário de
   Brasília no comentário; um grupo de `concurrency` por tarefa, então execuções da mesma fonte nunca se sobrepõem):
   - Comex Stat: diário 07:00 BRT; só ingere se `/general/dates/updated` mudou desde a última carga (`--force` reprocessa).
   - ANTAQ: segunda-feira 06:00 BRT (conector adiado — download fora do ar, prompt 08).
   - BCB PTAX: dias úteis 14:00 BRT.
   - Siscomex (DUIMP/DU-E da empresa): a cada 30 min das 08:00 às 19:00 BRT em dias úteis, só com a variável de
     repositório `SISCOMEX_ENABLED=true`.
   - ERP/TMS: upload de CSV em `/admin/importar` (grava `ingestion_runs` com fonte `csv`).
   - Disparo manual: `workflow_dispatch` com a tarefa (e `force`).
2. Cada execução grava `ingestion_runs` (fonte, início, fim, linhas, status, erro mascarado); problemas achados
   durante a ingestão vão para `data_quality_issues` com a fonte da ingestão.
3. **Qualidade** (`pnpm job:quality`, diário 07:30 BRT; `src/jobs/quality/`): regras com severidade (`error` distorce
   KPI, `warning` suspeito ou atrasado) — ordem temporal (ATD ≤ ATA ≤ entrega; descarga ≤ saída ≤ devolução do
   vazio), contêiner sem embarque, duplicidade provável, fatura × demurrage calculada com diferença > 1 dia, valores
   negativos e fonte atrasada. Cada execução **sincroniza** os problemas abertos da fonte `quality`: o que continua é
   mantido, o novo é aberto e o que sumiu é resolvido (`resolved_at`) — nada se repete a cada execução.
4. **Frescor** (`src/jobs/freshness.ts`; `pnpm job:freshness` imprime e sai com 1 se algo atrasou): SLA da última
   ingestão com sucesso — BCB 1 dia útil (+2 h de folga; feriados não modelados), Comex Stat 40 dias, ANTAQ 120 dias,
   Siscomex 2 h contadas só no horário comercial, CSV 7 dias.
5. **Alertas** (`pnpm job:alerts`, de hora em hora): contêineres abertos com free time restante ≤ `ALERT_THRESHOLD`
   (padrão 3, excedidos incluídos) → uma mensagem por armador e canal (e-mail via Resend, Teams via webhook), com
   terminal e custo do próximo dia por contêiner; no máximo um alerta por contêiner, canal e dia local
   (`alerts_sent`). Falha de envio não marca nada: a execução seguinte tenta de novo. Sem canal configurado, só log.
6. **Leitura**: páginas são Server Components que chamam `src/db/queries/*` diretamente ou `app/api/*` (para filtros
   no cliente; ver "API interna"). KPIs são calculados em `domain/kpis` sobre linhas filtradas.

## Modelo de dados (resumo — detalhes em `src/db/schema.ts`)

```mermaid
erDiagram
  ports ||--o{ shipments : "origem/destino"
  carriers ||--o{ shipments : opera
  terminals ||--o{ containers : armazena
  shipments ||--o{ containers : contém
  shipments ||--o{ customs_declarations : declara
  containers ||--o{ demurrage_invoices : cobra
  shipments ||--o{ shipment_events : registra
  routes ||--o{ route_waypoints : passa
  ports {
    text locode PK "UN/LOCODE ex. BRITJ"
    text name
    numeric lat
    numeric lon
    text country_iso3
  }
  shipments {
    uuid id PK
    text flow "import|export"
    text booking_ref
    text carrier_id FK
    text terminal_id FK
    text origin_locode FK
    text dest_locode FK
    date promised_date
    timestamptz etd
    timestamptz atd
    timestamptz eta_initial
    timestamptz ata
    timestamptz delivered_at
    int qty_ordered
    int qty_delivered
    numeric teus
    int contract_transit_days
    bool rolled
    text source "erp|csv|sim"
  }
  containers {
    text container_no PK "ISO 6346"
    uuid shipment_id FK
    text type "20DC|40HC|40RF…"
    text terminal_id FK
    timestamptz discharged_at
    timestamptz gate_out_at
    timestamptz empty_returned_at
    int free_days_demurrage
    int free_days_detention
    jsonb tariff_tiers
  }
  customs_declarations {
    text number PK
    text kind "DUIMP|DI|DUE"
    uuid shipment_id FK
    timestamptz registered_at
    text channel "verde|amarelo|vermelho|cinza"
    timestamptz channel_at
    timestamptz released_at
  }
  demurrage_invoices {
    uuid id PK
    text container_no FK
    text kind "demurrage|detention"
    int days
    bigint amount_cents
    text currency
    date invoice_date
    text status "aberta|paga|contestada"
  }
```

Tabelas públicas: `comex_monthly` (ano_mes, fluxo, país, NCM/SH4, UF, URF, via, município, fob_usd, kg, frete_usd),
`port_calls` (ANTAQ: porto, terminal, chegada, atracação, desatracação, carga), `fx_rates` (data, moeda, compra, venda),
`ingestion_runs`, `data_quality_issues`, `alerts_sent` (no máximo um alerta por contêiner, tipo e canal por dia) e
`users`.

Convenções do banco: instantes em `timestamptz`, datas locais em `date`, dinheiro em `bigint` de centavos com a moeda
ao lado (o FOB do Comex Stat também vai em centavos e volta em US$), listas fechadas como `text` + `check`, e chave
natural única em tudo que vem de fora (`booking_ref`, `container_no`, número da declaração, `invoice_no`,
`comex_monthly(ym, fluxo, país, SH4, UF, URF, via)` com `NULLS NOT DISTINCT`, `port_calls.external_id`), para
que toda gravação seja um upsert idempotente. Os repositórios (`src/db/repos/*`) devolvem linhas do domínio
(instantes ISO, valores em unidades) e só somam/contam: razões, médias e índices são KPIs de `src/domain`.

Dados simulados (`pnpm seed:sim`, `src/db/seed/simulate.ts`): 1.100 embarques com linha do tempo completa (atd →
ata → atracação → descarga → registro → canal → liberação → retirada → entrega → devolução do vazio), cortada em
"hoje"; contêineres e D&D só na importação; cada embarque tem gerador próprio (semente derivada da semente da
execução e do índice). Com a semente 20261124 e hoje = 24/11/2026, os últimos 90 dias dão OTIF ≈ 77% e OTD ≈ 80%,
como no protótipo.

## Páginas (rotas)
| Rota | Página | 3D | Principais KPIs |
|---|---|---|---|
| `/` | Torre de controle | Globo de rotas a partir de Itajaí | OTIF, OTD, pontualidade, lead time, desembaraço, demurrage, em risco, TEUs |
| `/brasil` | Comércio exterior Brasil × SC × Itajaí | Globo de parceiros + superfície mês × país | FOB, kg, variação a/a, participação, concentração (HHI), preço US$/kg |
| `/porto` | Complexo Itajaí–Navegantes | Barras 3D porto × mês (espera) | atracações, espera média, permanência, movimentação |
| `/rotas` | Rotas e armadores | Globo filtrável | pontualidade, transit real × contratado, rolagem |
| `/prazos` | Prazos e desembaraço | Superfície etapa × semana | lead time por etapa, canais, tempo por canal |
| `/demurrage` | Demurrage e alertas | Barras 3D armador × mês | dias, custo, free time usado, contêineres em risco, faturas |
| `/fontes` | Integrações e frescor | — | última execução, atraso, erros por fonte |
| `/admin/importar` | Importação de CSV | — | validação linha a linha |

## API interna (`src/app/api`)
Para os dashboards refiltrarem sem recarregar a página. Sempre leem do banco (`db/repos`, `db/queries`); fórmulas só
em `src/domain` (KPIs, `domain/routes.ts`, `domain/demurrageViews.ts`, `domain/comexViews.ts`). Todas são `GET`,
`runtime = 'nodejs'`, `revalidate = 300` e respondem `Cache-Control: private, max-age=300`.

Filtros comuns (`_lib/filters.ts`, Zod): `flow` (`import`|`export`), `period` (`30`|`90`|`180`|`custom`, padrão `90` =
últimos 90 dias locais incluindo hoje; `custom` exige `from` e `to` em AAAA-MM-DD, no máximo 1.098 dias), `carrier`,
`terminal`, `port` e `route` (UN/LOCODE). Filtro inválido → **400** `{ "error": "<mensagem em pt-BR>" }`; sem sessão →
**401**; erro inesperado → **500** com mensagem genérica (o detalhe só vai mascarado para o log).

| Rota | Parâmetros próprios | Resposta |
|---|---|---|
| `/api/kpis` | `ids=otif,otd,…` (padrão: todos), `scope` | `{ [id]: { value, n, target, tone, unit, p90? } }` na ordem pedida |
| `/api/routes` | — | `{ home, routes: [{ port, name, coords, teus, otd, otd_tone, transit_days, contract_days, deviation_days, path }] }`; `path` = `[Itajaí, ...pontos de passagem, porto]` em [lon, lat] |
| `/api/demurrage/matrix` | — | `{ months, carriers, carrier_names, cells: [{ carrier_id, ym, usd_cents, usd, containers }], other_currency_segments }` |
| `/api/demurrage/alerts` | `threshold` (0–30, padrão 3), `only_risk`, `limit` (1–500) | contêineres em aberto do mais urgente ao menos (retrato de hoje; ignora o período) |
| `/api/stages` | — | média e p90 por etapa (`stage_breakdown`) e contagem, % e tempo por canal (`channel_mix`) |
| `/api/comex/series` | `scope`, `country`, `sh4` | pontos mensais: FOB, kg, US$/kg, frete ÷ FOB |
| `/api/comex/breakdown` | `scope`, `by` (`country`\|`sh4`\|`via`\|`uf`\|`urf`\|`municipality`), `limit` (1–50) | FOB por dimensão com participação e "outros" |
| `/api/port-calls/summary` | `by` (`month`\|`terminal`) | escalas, carga (t) e espera para atracação |
| `/api/torre` | `flow`, `period` (30\|90\|180), `carrier` | tudo o que a torre de controle (`/`) mostra, de `db/queries/tower.ts`: 8 KPIs (+ demurrage em R$ e volume), rotas, matriz 6 meses, 9 alertas, etapas, canais, armadores e selo de fonte |
| `/api/brasil` | `flow`, `recorte` (`brasil`\|`sc`\|`urf-itajai`\|`municipios`), `ano`, `mes`, `sh2` | tudo de `/brasil` (`db/queries/brasil.ts`): KPIs, parceiros com variação, série com o ano anterior, superfície mês × país, preço × volume |
| `/api/porto` | `meses` (6\|12\|24), `portos` (lista de UN/LOCODE; vazio = só Itajaí) | tudo de `/porto` (`db/queries/porto.ts`): células porto × mês, KPIs do complexo, ranking do Sul |
| `/api/rotas` | `flow`, `period`, `carrier`, `port` (UN/LOCODE) | tudo de `/rotas` (`db/queries/rotas.ts`): KPIs, todas as rotas do globo, matriz armador × rota, ranking, histograma do desvio, navios atrasados |
| `/api/prazos` | `flow`, `period`, `carrier`, `embarque` | tudo de `/prazos` (`db/queries/prazos.ts`): KPIs, etapas, grade etapa × semana, canais, 20 maiores lead times com as etapas para o Gantt |
| `/api/demurrage` | `period`, `carrier` | tudo de `/demurrage` (`db/queries/demurrage.ts`): KPIs de D&D (US$ e R$), barras armador × 6 meses por segmento, alertas com embarque, faturas conferidas, contêineres do simulador |
| `/api/demurrage/alerts.csv` | `carrier` | todos os contêineres em aberto em CSV (`alertas-free-time-AAAA-MM-DD.csv`; `;`, vírgula decimal, BOM UTF-8) |
| `/api/health` | — (**pública**) | banco ok? e frescor por fonte (status, última ingestão, prazo); 503 se o banco cair; `no-store` |

- `scope` (Comex Stat): `brasil` → `br_country`, `sc` → `sc_country`, `itajai` (padrão) → `urf_detail`, `municipio`
  → `city_detail`. `share_itajai` sempre lê `br_urf` com o código da URF de Itajaí descoberto pela ingestão.
- **Sessão**: `requireUser(req, getDb)` (`_lib/auth.ts`) valida o cookie do Auth.js na tabela `sessions`; sem sessão
  válida → 401. Ver "Acesso" em `docs/SECURITY.md`.
- `tone`: ver "Tom" em `docs/KPIS.md`.
- As rotas de API são finas: a lógica fica em `src/db/queries/views.ts` e `tower.ts`, que as páginas (Server
  Components) chamam direto — página e API sempre mostram os mesmos números.
- Relógio: `appNow()` (`src/lib/clock.ts`). Fora de produção, `APP_NOW` fixa o "agora" (o Playwright usa
  `2026-11-24T12:00:00-03:00`, o dia da semente), então períodos e screenshots não mudam com a data.

### Comércio exterior (`/brasil`)
Uma linha do Comex Stat por recorte (`brasil` → `br_country`, `sc` → `sc_country`, `urf-itajai` → `urf_detail`,
`municipios` → `city_detail`), do 1º de janeiro até o mês escolhido (padrão: o último publicado), comparado com os
mesmos meses do ano anterior. Globo de parceiros com arcos a partir de Santos (Brasil) ou Itajaí (demais), cor pela
variação anual (±5% = estável; centróides em `components/charts3d/countryCentroids.ts`); superfície mês × 12 maiores
países; preço × volume dos 10 maiores SH4 (ou países, nos recortes sem produto). Dados só da ingestão real do Comex
Stat (decisão de 28/11/2026): sem ingestão, a página mostra o estado vazio explicando o motivo.

### Porto (`/porto`)
Atracações da ANTAQ (`port_calls`) de Itajaí e dos portos de comparação (Navegantes, Itapoá, São Francisco do Sul,
Imbituba, Paranaguá, Rio Grande) nos últimos 6/12/24 meses: barras 3D porto × mês da espera média (h) com a tabela
equivalente, série de espera e tempo atracado de Itajaí, movimentação mensal e ranking do Sul. KPIs do complexo
Itajaí + Navegantes. Sem simulação: enquanto a ANTAQ estiver fora do ar (prompt 08), a página explica e mostra "—".
O filtro de tipo de navegação do prompt fica para quando o conector existir (`port_calls` ainda não tem o campo).

### Rotas e armadores (`/rotas`)
Globo largo com todas as rotas do período; clicar numa coluna (ou no botão "Filtrar por <porto>", que espelha cada
coluna para teclado e leitor de tela) põe `?port=` na URL e filtra KPIs, matriz, ranking, histograma e navios
atrasados — o globo continua mostrando todas as rotas, com as outras esmaecidas. Navio atrasado = regra da
pontualidade (uma escala por `vessel_voyage`, ETA inicial mais cedo, tolerância de 24 h); sem `vessel_voyage` a
escala é o booking.

### Prazos e desembaraço (`/prazos`)
Superfície 3D etapa × semana (semana local, segunda a domingo, pela data de fim de cada etapa — a regra do
`stage_breakdown`) com a tabela "Etapas por semana" ao lado. Os 20 maiores lead times trazem a etapa responsável
(a que mais passou do p90 da etapa no período; se nenhuma passou, a mais acima da média). Escolher um embarque só
muda a URL (`?embarque=`) e abre o Gantt, com o p90 de cada etapa como prazo — sem nova consulta.

### Demurrage e alertas (`/demurrage`)
Custo D&D do período (US$; R$ pela PTAX do fim de cada período de uso), dias excedentes, incidência, custo por TEU,
uso do free time e contêineres em risco. Barras 3D armador × últimos 6 meses com Demurrage | Detention | Total (só troca
os dados, sem nova consulta; mesma escala nas três vistas; contêineres de free time combinado entram só no total).
Alertas com semáforo e botão "Baixar alertas (CSV)" (`/api/demurrage/alerts.csv`). Faturas comparadas com o cálculo
(`domain/invoiceCheck.ts`, o mesmo do job de qualidade): mais de 1 dia de diferença = divergente, destacada.
Simulador de free time no navegador (`domain/simulator.ts`): troca o free time de um armador e recalcula o custo do
período com `domain/demurrage` — com o free time de cada contêiner, reproduz o `dd_cost`.

### Acesso, navegação e fontes (prompt 19)
`/login` (link mágico; atalhos de desenvolvimento fora de produção), `middleware.ts` (sem cookie → `/login?next=` ou
401), menu no layout raiz (`app/_lib/nav.tsx` + `components/ui/SiteNav.tsx`: Torre, Brasil, Porto, Rotas, Prazos,
Demurrage, Fontes e Importar só para admin; `aria-current` na página atual; Sair encerra a sessão no banco), 404 no
visual Ylumora. `/fontes`: um cartão por fonte com a última execução, status, linhas, atraso contra o SLA
(`domain/freshness.ts`, as mesmas regras do job e do `/api/health`), últimos erros (mascarados) e problemas de qualidade
abertos; "Rodar agora" (admin) dispara o `ingest.yml` via `workflow_dispatch` (`app/fontes/dispatch.ts`).

### Torre de controle (`/`)
Server Component lê a sessão (sem sessão: cartão "Entre para ver a torre"; em desenvolvimento, botão do login de
desenvolvimento) e renderiza o estado inicial com `towerData`. Os filtros (`?flow=&period=&carrier=`) ficam na URL
(`history.replaceState`) e chamam `/api/torre`; o mesmo globo e as mesmas barras recebem dados novos sem recriar o
canvas. As barras 3D têm eixos fixos (todos os armadores × últimos 6 meses, só o fluxo filtra). O quadro de
integrações lê `/api/health` no navegador. Selo "exemplo" quando os embarques simulados são metade ou mais.

## Decisões principais
- ADR 0001 — Stack Next.js + Postgres + Drizzle.
- ADR 0002 — Motor 3D próprio em canvas 2D (sem WebGL) por compatibilidade com navegadores corporativos e iframes.
- ADR 0003 — Ingestão fora da requisição do usuário (jobs agendados) e leitura só do banco.
- ADR 0004 — Siscomex atrás de feature flag e certificado no servidor; modo simulado por padrão.
- ADR 0005 — Ambientes preview/staging/produção na Vercel (`gru1`) + Neon; variáveis validadas no build e na
  largada (`src/lib/env.ts`); migrações depois do build com trava para destrutivas (`src/db/migrationGuard.ts`);
  primeira carga `pnpm bootstrap:prod` (`src/jobs/bootstrap.ts`); alertas de operação no Teams (`src/jobs/ops.ts`).

## Deploy e operação
```
PR ──► Vercel preview (branch Neon por PR + simulação) ──► merge staging ──► staging (Neon staging) ─► smoke
                                                          merge main ─────► produção (Neon main) ───► smoke
GitHub Actions (environment: production|staging): ingest.yml (cron) · nightly.yml (contratos + staging) ·
backup.yml (semanal, criptografado) · deploy-smoke.yml · ci.yml (obrigatório na main)
```
