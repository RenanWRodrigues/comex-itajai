# Dicionário de indicadores

Convenções gerais
- Fuso: `America/Sao_Paulo`. "Data local" = data no fuso de São Paulo.
- Período: o KPI usa a **data de referência** indicada em cada linha (ex.: OTD usa `promised_date`).
- Arredondamento: só na apresentação (1 casa para %, 1 casa para dias). Cálculo em precisão total.
- Denominador zero → resultado `null` (UI mostra "—"), nunca 0%.
- Cada KPI vive em `src/domain/kpis/<id>.ts`, exporta `compute(rows, opts)` e `meta` (nome, unidade, meta, polaridade).

## Nível de serviço
| id | Nome | Fórmula | Data de referência | Meta padrão | Polaridade |
|---|---|---|---|---|---|
| `otd` | OTD | entregues com `delivered_at` (data local) ≤ `promised_date` ÷ entregues com `promised_date` | promised_date | 95% | maior melhor |
| `otif` | OTIF | entregues no prazo **e** `qty_delivered ≥ qty_ordered` ÷ entregues com promised_date e quantidades | promised_date | 95% | maior melhor |
| `schedule_reliability` | Pontualidade do armador | navios com `ata ≤ eta_initial + 24h` ÷ navios com ata e eta_initial | ata | 85% | maior melhor |
| `rollover_rate` | Taxa de rolagem | bookings com `rolled = true` ÷ bookings | etd | ≤ 5% | menor melhor |

## Prazos (dias, média e p90)
| id | Nome | Fórmula |
|---|---|---|
| `transit_real` | Trânsito real | `ata − atd` |
| `transit_deviation` | Desvio de trânsito | `transit_real − contract_transit_days` |
| `lead_time` | Lead time porta a porta | `delivered_at − atd` |
| `berth_wait` | Espera para atracação | `berthed_at − ata` (ANTAQ ou evento do terminal) |
| `berth_stay` | Tempo atracado | `unberthed_at − berthed_at` (ANTAQ) |
| `dwell_time` | Permanência no terminal | `gate_out_at − discharged_at` |
| `clearance_time` | Desembaraço | `released_at − registered_at` (DUIMP/DI/DU-E) |
| `stage_breakdown` | Etapas | trânsito (atd→ata) · espera (ata→berthed) · descarga (berthed→discharged) · registro (discharged→registered) · parametrização (registered→channel_at) · liberação (channel_at→released) · retirada (released→gate_out) · entrega (gate_out→delivered) |
| `channel_mix` | Canais | contagem e % por canal verde/amarelo/vermelho/cinza + tempo médio `released_at − registered_at` por canal |

Etapa com timestamp faltando é **excluída da média daquela etapa** (não vira zero) e contada em `data_quality_issues`.

## Demurrage e detention
Definições
- **Dias usados de demurrage** = (data local de `gate_out_at` − data local de `discharged_at`) + 1. O dia da descarga conta como dia 1.
- **Dias usados de detention** = (data local de `empty_returned_at` − data local de `gate_out_at`) + 1.
- **Modo combinado** (`free_mode = combined`): dias usados = (data local de `empty_returned_at` − data local de `discharged_at`) + 1, com um único free time.
- **Excedente** = max(0, dias usados − free time).
- **Custo** = soma, para cada dia excedente k = 1…n, da tarifa da faixa que contém k (`tariff_tiers`: `[{from:1,to:5,rate_cents:10000},{from:6,to:null,rate_cents:15000}]`), por contêiner, na moeda do contrato.
- **Contêiner em aberto** (sem `gate_out_at`): usa hoje (data local) como fim provisório → `free_days_remaining = free − dias usados até hoje`.
- **Em risco**: `free_days_remaining ≤ threshold` (padrão 3), incluindo valores negativos (já excedido).

| id | Nome | Fórmula |
|---|---|---|
| `dd_days` | Dias de D&D | soma dos excedentes no período (data de referência: fim do período de uso) |
| `dd_cost` | Custo de D&D | soma dos custos; conversão para R$ pela PTAX de venda da data da fatura (ou do fim do uso se não faturado) |
| `dd_cost_per_teu` | Custo D&D por TEU | `dd_cost ÷ TEUs` dos embarques do período |
| `free_time_usage` | Uso do free time | dias usados ÷ free time (média) |
| `containers_at_risk` | Contêineres em risco | contagem de contêineres em aberto com `free_days_remaining ≤ threshold` |
| `dd_incidence` | Incidência | contêineres com excedente > 0 ÷ contêineres com uso encerrado |

## Comércio exterior (Comex Stat)
| id | Nome | Fórmula |
|---|---|---|
| `fob` | Valor FOB | soma `fob_usd` |
| `fob_yoy` | Variação anual | `fob(período) ÷ fob(mesmo período do ano anterior) − 1` |
| `share_itajai` | Participação de Itajaí | FOB da URF de Itajaí ÷ FOB Brasil (mesmo fluxo e período) |
| `price_per_kg` | Preço médio | `fob_usd ÷ kg` |
| `freight_share` | Frete sobre FOB | `freight_usd ÷ fob_usd` (importação) |
| `hhi` | Concentração (HHI) | Σ (participação de cada país em %)² — 0 a 10.000 |
| `volume_price_split` | Decomposição preço × volume | Δvalor = Δvolume×preço₀ + Δpreço×volume₁ |

## Convenções de implementação
Regras que as fórmulas acima não fixavam e que o código (`src/domain`) segue. Mudou aqui, mude o código e os testes
no mesmo commit.

Unidades (`meta.unit`)
- `pct`: proporção limitada a [0, 1] (OTD, OTIF, incidência…). `ratio`: razão sem limite exibida em % (uso do free
  time, frete sobre FOB). `pct_change`: variação com sinal (variação anual). `usd` em **dólares** (não centavos),
  `usd_per_kg`, `days`, `count`, `index` (HHI).
- Cada KPI declara em `meta.input` qual lista de linhas lê (`shipments`, `containers`, `declarations`, `comex`,
  `port_calls`); `computeKpi(id, inputs, opts)` do registry entrega a lista certa.

Nível de serviço
- Pontualidade: "no prazo" inclui exatamente 24 h. Reservas com o mesmo `vessel_voyage` contam como **uma** escala, com
  o ETA inicial mais cedo entre elas; sem `vessel_voyage`, cada reserva é uma escala.
- OTIF: entrega acima do pedido conta como completa.

Prazos
- Tempo decorrido real em dias fracionários (horas ÷ 24), não dias de calendário: 54 h = 2,25 dias (C1).
- Data de referência = **fim** do intervalo (trânsito → `ata`, lead time → `delivered_at`, espera → `berthed_at`,
  tempo atracado → `unberthed_at`,
  permanência → `gate_out_at`, desembaraço → `released_at`; em `stage_breakdown`, o fim de cada etapa).
- p90 por interpolação linear entre posições vizinhas (como PERCENTIL.INC do Excel).
- Linha com o fim no período mas sem o início sai da média e é contada em `detail.missing` (vira
  `data_quality_issues` na ingestão); fim antes do início sai da média e é contado em `detail.invalid`.
- `stage_breakdown`: `value` = soma das médias das etapas com dados. `channel_mix`: `value` = participação do canal
  verde; data de referência = `registered_at`; o tempo por canal só usa declarações liberadas.

Demurrage e detention
- Cada segmento (demurrage, detention ou combinado) entra no período pela data do seu fim; segmento em aberto termina
  provisoriamente **hoje**. `dd_days` e `dd_cost` incluem os provisórios e os informam à parte em `detail`.
- `dd_cost`: `value` em US$; valores em outras moedas ficam em `detail.by_currency_cents` (centavos por moeda) até a
  conversão pela PTAX (`domain/fx.ts`, prompt 09).
- `dd_cost_per_teu`: TEUs dos contêineres com segmento cobrado terminando no período (inclusive os de custo zero), pelo
  tipo: 20' = 1 TEU, 40'/45' = 2 TEU.
- `containers_at_risk` é um retrato de hoje (não usa o período) e olha o segmento que está correndo: demurrage antes
  da saída, detention depois (ou o combinado). `n` = contêineres em aberto.
- `dd_incidence`: contêineres com excedente total > 0 ÷ contêineres com vazio devolvido no período.
- Demurrage e detention usam as mesmas `tariff_tiers` do contêiner. As faixas precisam cobrir 1, 2, 3… sem buracos nem
  sobreposição (o schema recusa); se a última faixa for fechada, os dias seguintes pagam a tarifa dela.

Comércio exterior
- Um mês do Comex Stat entra no período quando o **dia 1** do mês está no período.
- Cada KPI recebe linhas de **um** recorte (`scope`, docs/DATA_SOURCES.md §1), nunca de vários: FOB, variação, HHI,
  preço/kg e frete do Brasil usam `br_country`; de SC, `sc_country`; de Itajaí, `urf_detail` (ou `city_detail` para
  o município). `share_itajai` usa `br_urf` (soma de todas as URFs = Brasil) com `opts.urf` vindo de `ref_codes`.
- Variação anual e decomposição comparam com o mesmo período deslocado um ano (29/02 → 28/02).
- `share_itajai` exige o código da URF de Itajaí em `opts.urf`, lido de `/general/filters/urf` (sem ele → `null`).
- `freight_share` só usa linhas de importação com frete informado. `hhi` ignora linhas sem país.
- `volume_price_split` usa o preço médio ponderado (US$/kg): mudança de mix de produtos aparece na parte de preço.

Tom (`src/domain/kpis/tone.ts`; cor do cartão e da nota da meta)
- `good`: do lado certo da meta (≥ meta se maior é melhor; ≤ meta se menor é melhor). Bater a meta exatamente é `good`.
- `warn`: do lado errado por até uma faixa — **7 p.p.** para `pct`/`ratio` (OTD 88%–94,9% com meta 95%; rolagem
  5,1%–12% com meta 5%); nas demais unidades, 10% da meta. A faixa é ajustável por KPI com `meta.toneBand`.
- `bad`: além da faixa. `ref`: KPI sem meta ou sem valor (`null`) — mostrado como referência, sem verde nem vermelho.

Rotas (`src/domain/routes.ts`)
- Uma entrada por porto estrangeiro (origem na importação, destino na exportação), juntando os dois fluxos. TEUs pela
  data de embarque (`atd`); OTD, trânsito e desvio com as datas de referência dos próprios KPIs.
- Pior rota = menor OTD; empate vai para a de mais TEUs.

## Vetores de teste obrigatórios
Copie estes casos para `src/domain/kpis/__tests__/vectors.test.ts`. Todos os horários em `-03:00` salvo indicação.

| # | KPI | Entrada | Esperado |
|---|---|---|---|
| D1 | demurrage | descarga 2026-11-01 10:00, gate-out 2026-11-10 09:00, free 7, faixa única 100 US$/dia | usados 10, excedente 3, custo US$ 300 |
| D2 | demurrage | descarga 2026-11-01 23:50, gate-out 2026-11-02 00:10, free 7 | usados 2, excedente 0, custo 0 |
| D3 | demurrage | descarga 2026-11-01, gate-out 2026-11-15, free 7, faixas 1–5 = 100, 6+ = 150 | usados 15, excedente 8, custo 5×100 + 3×150 = US$ 950 |
| D4 | em risco | hoje 2026-11-24, descarga 2026-11-20, sem gate-out, free 7, limite 3 | usados 5, restantes 2, em risco = sim |
| D5 | combinado | free combinado 14, descarga 2026-11-01, gate-out 2026-11-08, devolução vazio 2026-11-12 | usados 12, excedente 0 |
| D6 | fuso | descarga `2026-11-01T02:30:00Z` (= 31/10 23:30 local), gate-out 2026-11-07 12:00, free 7 | usados 8, excedente 1 |
| D7 | detention | gate-out 2026-11-10, devolução 2026-11-25, free detention 10, tarifa 80 | usados 16, excedente 6, custo US$ 480 |
| O1 | otd | prometido 2026-11-10, entregue 2026-11-10 22:00 | no prazo |
| O2 | otd | prometido 2026-11-10, entregue 2026-11-11 00:30 | atrasado |
| O3 | otif | no prazo, pedido 100, entregue 98 | não OTIF |
| O4 | otd | 0 embarques entregues | `null` |
| S1 | pontualidade | ETA 2026-11-05 10:00, ATA 2026-11-06 09:00 | no prazo |
| S2 | pontualidade | ETA 2026-11-05 10:00, ATA 2026-11-06 11:00 | atrasado |
| H1 | hhi | participações 50%, 30%, 20% | 3.800 |
| C1 | clearance | registro 2026-11-03 09:00, liberação 2026-11-05 15:00 | 2,25 dias |
| P1 | preço × volume | 2025: 100 t a US$ 2/kg; 2026: 120 t a US$ 2,5/kg | Δvalor 100.000 = volume 40.000 + preço 60.000 |
