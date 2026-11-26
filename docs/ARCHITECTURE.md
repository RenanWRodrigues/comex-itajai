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
1. **Ingestão agendada** (GitHub Actions → `pnpm ingest --source=…`):
   - Comex Stat: mensal (dados do mês anterior saem no início do mês) → verificar diariamente `/general/dates/updated`.
   - ANTAQ: base atualizada periodicamente → verificar semanalmente.
   - BCB PTAX: diário, dias úteis após 13h30.
   - Siscomex (DUIMP/DU-E da empresa): a cada 30 min em horário comercial, respeitando limites.
   - ERP/TMS: upload de CSV em `/admin/importar` ou API interna (a definir).
2. Cada execução grava `ingestion_runs` (fonte, início, fim, linhas, status, erro) e roda as regras de qualidade.
3. **Leitura**: páginas são Server Components que chamam `src/db/queries/*` diretamente ou `app/api/*` (para filtros
   no cliente). KPIs são calculados em `domain/kpis` sobre linhas filtradas.
4. **Alertas**: job `alerts:free-time` a cada hora: contêineres com free time ≤ N dias → e-mail/Teams.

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

## Decisões principais
- ADR 0001 — Stack Next.js + Postgres + Drizzle.
- ADR 0002 — Motor 3D próprio em canvas 2D (sem WebGL) por compatibilidade com navegadores corporativos e iframes.
- ADR 0003 — Ingestão fora da requisição do usuário (jobs agendados) e leitura só do banco.
- ADR 0004 — Siscomex atrás de feature flag e certificado no servidor; modo simulado por padrão.
