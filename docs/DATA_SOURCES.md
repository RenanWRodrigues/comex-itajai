# Fontes de dados

> Verifique cada endpoint com `pnpm fixtures:record` antes de implementar o conector. Se o formato real divergir
> deste documento, atualize aqui **e** o schema Zod no mesmo commit.

## 1. Comex Stat (MDIC/Secex) — aberta, gratuita
- Base: `https://api-comexstat.mdic.gov.br`
- Consultas (POST, JSON): `/general` (Brasil, 1997→), `/cities` (por município, 1997→), `/historical-data/` (1989–1996).
- Descoberta (GET): `/general/details`, `/general/filters`, `/general/filters/{filtro}`, `/general/metrics`,
  `/general/dates/updated`, tabelas auxiliares de países, NCM, UF, URF, vias.
- Grupos usados (`details`): `country`, `state`, `urf` (unidade da Receita), `via`, `ncm`, `heading` (SH4), `chapter` (SH2), `economicBlock`.
- Métricas: `metricFOB`, `metricKG`, `metricStatistic`, e em importação `metricFreight`, `metricInsurance`, `metricCIF`
  (confirme em `/general/metrics`).
- Corpo exemplo (confirmar nomes na descoberta):
  ```json
  {"flow":"import","monthDetail":true,"period":{"from":"2026-01","to":"2026-10"},
   "filters":[{"filter":"urf","values":["0927800"]}],"details":["country","heading","via"],"metrics":["metricFOB","metricKG"]}
  ```
  O código da URF do Porto de Itajaí deve ser obtido em `/general/filters/urf` (não confie em código fixo).
- Limites: a API costuma devolver **HTTP 429** pedindo nova tentativa em **10 s**, e às vezes timeout; respostas muito
  grandes são recusadas — quebre por ano e por fluxo. Retry: até 5 tentativas, espera ≥ 10 s, jitter.
- Atualização: mensal, no início do mês seguinte.
- **Verificado na API real (gravação de 27/11/2026, fixtures em `tests/fixtures/comexstat/`; especificação OpenAPI em
  `/docs/doc.yaml`):**
  - O período **não pode atravessar o ano**: `2025-11`→`2026-10` devolve lista vazia (HTTP 200). Toda consulta fica
    dentro de um ano.
  - Consultas: `{ data: { list: [...] } }`; cada linha traz só os `details` pedidos (`year`, `monthNumber`, `country`,
    `state`, `urf`, `via`, `headingCode`/`heading`; em `/cities`, `noMunMinsgUf`) e as métricas **como texto**.
  - País, UF, via e município vêm **pelo nome** ("China", "Santa Catarina", "MARITIMA", "Itajaí - SC"); a URF vem como
    "0927800 - ITAJAI". Os códigos saem das tabelas: `/tables/ways` (via → código), `/tables/uf` (nome → sigla),
    `/tables/countries` (nome → código da Receita) e `/tables/countries/{id}` (→ `coPaisIsoa3`, ISO alfa-3; não há
    consulta em lote: uma chamada por país, guardada em `ref_codes`).
  - Valores de filtro (`/general/filters/{f}`) vêm aninhados: `{ data: [[{ id, text }…]] }`.
  - **Códigos de UF são do Comex Stat, não do IBGE**: SC = `44` (o `42` é o Paraná). Nunca fixar.
  - **Três URFs se chamam "ITAJAI"** (`0920600`, `0925100`, `0927800`); só `0927800` tem movimento em 2026. A
    ingestão escolhe, entre as candidatas, a de maior FOB. Navegantes não tem URF própria.
  - Busca de município (`/tables/cities?search=`) **diferencia acento**: "itajai" não acha, "Itajaí" acha
    (`4208203`; Navegantes `4211306`).
  - Volume: o Brasil inteiro por país × SH4 × via × URF × UF tem ~86 mil linhas (31 MB) **por mês** e fluxo.
- **O que guardamos** (`comex_monthly.scope`; recortes não se somam entre si, um KPI recebe linhas de um só):
  | scope | Consulta | Linhas/mês |
  |---|---|---|
  | `br_country` | Brasil × país | ~190 |
  | `br_state` | Brasil × UF | ~27 |
  | `br_urf` | Brasil × URF (base da participação de Itajaí) | ~150 |
  | `sc_country` | SC × país | ~150 |
  | `urf_detail` | URF de Itajaí × país × SH4 × via | ~7.500 |
  | `city_detail` | `/cities`: Itajaí e Navegantes × país × SH4 | ~2.000 |
  Janela: do último mês gravado − 2 (revisões; os meses relidos são **substituídos**) até o último publicado; na
  primeira carga, desde janeiro do ano anterior. Pedaços de 12 meses nos agregados e de 3 nos detalhados, sem
  atravessar o ano. Consultas a 6/min (timeout 120 s), tabelas a 30/min.

## 2. ANTAQ — Estatístico Aquaviário (dados abertos)
- Página de download da base histórica: `https://web3.antaq.gov.br/ea/sense/download.html#pt`
- Arquivos anuais compactados com tabelas em texto separado por `;` (atracações, tempos de atracação, carga…).
  **Confirme nomes de arquivos e colunas** na primeira gravação e registre aqui.
- Uso: tempo de espera para atracação, tempo atracado, movimentação por porto/terminal/mês para Itajaí, Navegantes,
  Itapoá, São Francisco do Sul, Paranaguá, Santos, Rio Grande.
- Atualização: periódica (inventário de dados da ANTAQ cita atualização trimestral do download).
- Implementação: baixar zip → stream de descompactação → parse CSV `;` com `latin1`/`utf8` conforme cabeçalho → upsert.
- **Situação em 27/11/2026: sem download disponível — conector adiado (prompt 08 pendente).**
  - `web3.antaq.gov.br` não existe mais no DNS (NXDOMAIN em resolvedor público).
  - `estatistica.antaq.gov.br/ea/sense/download.html` redireciona para o aviso
    [Painel Estatístico Aquaviário Indisponível](https://www.gov.br/antaq/pt-br/central-de-conteudos/publicacoes-da-antaq/publicacoes-off/painel-estatistico-aquaviario-indisponivel)
    (publicado em 23/06/2026, previsão de volta "até 10/07", modificado em 23/07/2026; ainda fora do ar).
  - As páginas de Estatística e de Dados Abertos da ANTAQ no gov.br não têm link de arquivo.
  - Projetos de terceiros relatam a mesma migração e citam arquivos anuais `{ano}Atracacao.txt` com `;` — **não
    confirmado na fonte oficial**; colunas e encoding só serão fixados com um arquivo real gravado.
  - Retomar: quando o download voltar, gravar a fixture real, registrar aqui URL, nomes de arquivo, encoding e colunas,
    e executar o prompt 08. Até lá `pnpm ingest --source=antaq` explica o bloqueio e `/porto` (prompt 16) não terá
    espera por porto (a tabela `port_calls` fica vazia).

## 3. Banco Central — gratuito
- PTAX (Olinda): `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@dataInicial='MM-DD-YYYY'&@dataFinalCotacao='MM-DD-YYYY'&$format=json`
  → `value[]` com `cotacaoCompra`, `cotacaoVenda`, `dataHoraCotacao`.
- SGS: `https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json&dataInicial=dd/MM/aaaa&dataFinal=dd/MM/aaaa`
  - Consultas por período limitadas a **10 anos**; o atalho `/ultimos/N` devolve **no máximo 20** valores.
  - Série 1 = dólar comercial venda (diário).
- **Verificado na API real (27/11/2026, fixtures em `tests/fixtures/bcb/`):**
  - `CotacaoDolarPeriodo` traz **só o fechamento** (uma cotação por dia útil, ~13h). Para outras moedas,
    `CotacaoMoedaPeriodo(moeda=@moeda,…)` traz **todos os boletins** (`tipoBoletim`: Abertura, Intermediário…,
    Fechamento) — e o último Intermediário sai no mesmo segundo do Fechamento com outro valor: escolhe-se pelo
    `tipoBoletim = Fechamento`, o horário só desempata.
  - `dataHoraCotacao` "AAAA-MM-DD HH:MM:SS.ffffff" com fração de 0 a 6 dígitos (compare pelo valor, não pelo texto).
  - Parâmetros podem ir codificados (`%40dataInicial=%2711-19-2026%27`); ~2 anos vêm numa chamada (478 linhas).
  - Feriados não aparecem (ex.: 20/11, Consciência Negra). A PTAX do dia só existe após ~13h.
  - SGS: `[{ data: "dd/MM/aaaa", valor: "5.8889" }]`; a série 1 é igual à PTAX de venda. Responde 502 de vez em quando
    (o cliente repete).
- **No projeto:** `pnpm ingest --source=bcb` grava a PTAX de **USD e EUR** em `fx_rates` (da última data − 5 dias,
  ou de janeiro do ano anterior, até hoje). `src/domain/fx.ts` (`toBrl`) usa a venda do dia ou do último dia útil
  anterior; sem cotação nos 7 dias anteriores → `null` (e a ingestão avisa `ptax_desatualizada`).

## 4. Portal Único Siscomex — dados da própria empresa (autenticado)
- Documentação: `https://docs.portalunico.siscomex.gov.br` (introdução à API pública e Swagger por módulo: DUIMP, DU-E, CCT).
- Autenticação: `POST https://portalunico.siscomex.gov.br/portal/api/autenticar` com **TLS mútuo e certificado
  ICP-Brasil (e-CPF/e-CNPJ)** do representante, header `Role-Type` com o perfil (ex.: `IMPEXP`; confirmar na documentação).
  Resposta traz os headers `Set-Token` (enviar como `Authorization`) e `X-CSRF-Token` (enviar como `X-CSRF-Token`),
  válidos por **60 minutos**. Ambiente de validação: `https://val.portalunico.siscomex.gov.br`.
- Regras: **não autenticar em intervalos < 60 s**; reutilizar o token até expirar; respeitar o limite de consultas
  automatizadas à DUIMP publicado pelo Siscomex; nunca paralelizar autenticação.
- Uso no projeto: situação da DUIMP/DI (registro, canal, desembaraço), DU-E (registro, desembaraço, averbação),
  presença de carga. Campos exatos: consultar Swagger e gravar fixtures **anonimizadas**.
- Alternativa paga: APIs do Serpro (Consulta DU-E, Integra Comex) — fora do escopo inicial.
- Padrão: `SISCOMEX_ENABLED=false` → conector usa fixtures/simulação.
- **Configuração da empresa (confirmada em 27/11/2026):** perfil `IMPEXP`, ambiente de **validação** primeiro, só
  consultas de **DUIMP**.
- **Especificação usada** (Swagger 2.0 "Declaração Única de Importação - API do importador" v77.1.0, em
  `docs.portalunico.siscomex.gov.br/api/dimp/intervenientes-privados.json`, basePath `/duimp-api/api/ext`):
  - `GET /duimp/{numero}/versoes` → versão vigente (`numero`, `versao`, `dataRegistro`);
  - `GET /duimp/{numero}/{versao}` → dados gerais: `identificacao.dataRegistro` ('yyyy-MM-dd'T'HH:mm:ssZ', fuso sem
    dois-pontos), `resultadoAnaliseRisco.canalConsolidado` (VERDE/AMARELO/VERMELHO/CINZA), `situacao.situacaoDuimp`
    (REGISTRADA_AGUARDANDO_CANAL, EM_CONFERENCIA_SELECIONADA, DESEMBARACADA_*, ENTREGA_ANTECIPADA_*).
  - Número da DUIMP: 15 caracteres `AABRSSSSSSSSSSD`.
  - **Não há data do canal nem do desembaraço** na consulta. Elas existem só na notificação push ("Mudança no
    andamento da situação", campo `dataEvento`), que exige assinar um endereço HTTPS público. Por ora a ingestão
    consulta periodicamente e grava como `channel_at`/`released_at` o momento em que **viu pela primeira vez** o canal
    / a situação DESEMBARACADA (precisão = intervalo do cron, ~30 min; nunca move uma data já gravada). "Entrega
    antecipada" não conta como desembaraço. Evolução: assinar a notificação push.
  - Fixtures em `tests/fixtures/siscomex/` são **sintéticas** (montadas do Swagger): o portal exige o certificado da
    empresa e a ingestão real é bloqueada para o Claude Code. Regravar com `pnpm fixtures:record --source=siscomex
    --i-understand-real-data` (com `SISCOMEX_FIXTURE_DUIMP`) quando houver acesso à validação.
- **No projeto:** `pnpm ingest --source=siscomex` consulta as DUIMPs não desembaraçadas ou atualizadas nas últimas 72 h
  (até 200 por execução, as mais antigas primeiro), 2 consultas por DUIMP, fila serial a `SISCOMEX_MAX_RPM` (padrão 10,
  espaçadas igualmente). Desligado, usa o Portal simulado (`fake.ts`) **só sobre declarações simuladas**; ligado, **só
  sobre as reais** — um modo nunca escreve nas declarações do outro.

## 5. Dados internos (ERP/TMS/armadores)
- Embarques, contêineres, eventos (ETD/ATD/ETA/ATA, descarga, gate-out, devolução de vazio), faturas de demurrage,
  free time e tarifas por armador/contrato.
- Entrada inicial: upload CSV com templates em `data/templates/`. Depois: API do ERP/TMS (fora do escopo deste kit).

## 6. Referências geográficas
- `world-atlas` (TopoJSON, Natural Earth 110m, domínio público) para o globo.
- UN/LOCODE para portos (lista curada em `src/db/seed/ports.ts`, com lat/lon).
- Rotas marítimas: pontos de passagem curados em `src/db/seed/routes.ts` (copiar de `design-reference/comex-itajai-3d.html`, objeto `PORTS`).
