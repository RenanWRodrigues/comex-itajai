# Kit Claude Code · Ylumora Comex Itajaí

Tudo o que o Claude Code precisa para construir, do zero e com testes, a **torre de controle de comércio exterior
marítimo de Itajaí–Navegantes**: dashboards no visual Ylumora AI, gráficos 3D giratórios, KPIs logísticos (OTIF, OTD,
pontualidade, lead time, desembaraço, demurrage/detention) e integração com Comex Stat, ANTAQ, Banco Central e Portal
Único Siscomex.

## Conteúdo
```
CLAUDE.md                     regras do projeto lidas pelo Claude Code em toda sessão
README.md                     este guia
.claude/
  settings.json               permissões (libera pnpm/testes; bloqueia .env, certificados e ingestão real do Siscomex)
  skills/                     8 skills: ylumora-design, motor-3d, kpi-comex-maritimo, conector-api, novo-kpi,
                              testes, siscomex, definicao-de-pronto (com modelos, vetores e script de scaffold)
  commands/                   /novo-kpi, /novo-conector, /testar, /verificar-fontes, /revisar
  agents/                     test-engineer, code-reviewer, data-auditor
docs/
  ARCHITECTURE.md             camadas, fluxo de dados, modelo de dados (ERD), páginas
  KPIS.md                     dicionário de indicadores com fórmulas e vetores de teste
  DATA_SOURCES.md             endpoints, limites e regras de cada fonte
  DESIGN_SYSTEM.md            tokens, fundo espacial, componentes, regras do 3D
  TESTING.md                  pirâmide de testes, metas de cobertura, como testar o 3D, CI
  SECURITY.md                 segredos, certificado e-CNPJ, LGPD, uploads
  adr/                        4 decisões de arquitetura
prompts/                      22 prompts (00 a 21), cada um com tarefas, testes prontos e critérios de aceite
design-reference/
  comex-itajai-3d.html        protótipo da torre de controle (abrir no navegador)
  globo-comercio-exterior-3d.html  protótipo do globo "Para onde vai o Brasil?"
  lite3d.js                   motor 3D de referência (canvas 2D, sem WebGL)
  assets/                     logo Ylumora AI, fundo espacial 1920×1080, print do site
  fixtures/                   TopoJSON mínimo para testes do 3D
data/templates/               modelos de CSV (embarques, contêineres, eventos, faturas)
```

## Como usar
1. Pré-requisitos: Node 20+, pnpm 9+, Git, Claude Code; contas GitHub e Vercel; Neon (Postgres) para staging/produção;
   opcional: Resend (e-mail) e webhook do Teams. Para o Siscomex: certificado ICP-Brasil e perfil no Portal Único.
2. Crie um repositório vazio e copie **todo** o conteúdo deste kit para a raiz.
3. Abra o Claude Code na pasta. Ative o modo de plano e cole `prompts/00-visao-e-plano.md`.
4. Execute os prompts **na ordem**, um por vez, conferindo os critérios de aceite e fazendo commit ao fim de cada um:

| # | Prompt | Entrega | Testes principais |
|---|---|---|---|
| 00 | Visão e plano | plano revisado | — |
| 01 | Bootstrap | app, Vitest, Playwright, CI, regras de camadas | smoke, arquitetura |
| 02 | Design system | tokens, fundo espacial, componentes | formatadores, componentes, visual, axe |
| 03 | Motor 3D | globo, barras e superfície 3D em TS | matemática (inclui propriedade), colisão, pixels, snapshot, desempenho |
| 04 | Domínio e KPIs | 25 KPIs, demurrage, fuso | vetores do KPIS.md, propriedades |
| 05 | Banco e simulação | schema, repositórios, seed determinístico | migrações, seed, idempotência |
| 06 | HTTP e fixtures | cliente com retry/limite, logger, gravador | 429/Retry-After, timeout, máscara |
| 07 | Comex Stat | ingestão Brasil/SC/Itajaí | contrato, mapeamento, incremental |
| 08 | ANTAQ | atracações e espera | parser `;`/Latin-1, espera em horas |
| 09 | Banco Central | PTAX e SGS | janelas de 10 anos, fechamento, conversão |
| 10 | Siscomex | DUIMP/DU-E com mTLS | regra dos 60 s, token 55 min, 401, fixtures limpas |
| 11 | Importação CSV | upload validado | ISO 6346, mensagens pt-BR, fórmulas neutralizadas |
| 12 | Ingestão e qualidade | agendamento, frescor, alertas | regras, SLA, alerta sem repetição |
| 13 | API | endpoints filtrados | filtros, tom pela meta, health |
| 14 | Gráficos 2D | SVG e tabelas | componentes, visual |
| 15 | Torre de controle | página `/` | e2e de filtros, 3D, visual, axe |
| 16 | Brasil e Porto | `/brasil`, `/porto` | recortes, preço × volume |
| 17 | Rotas e Prazos | `/rotas`, `/prazos` | filtro pelo globo, Gantt, superfície |
| 18 | Demurrage | `/demurrage` | simulador, CSV, divergência |
| 19 | Auth e fontes | login, papéis, `/fontes` | redirecionamento, papéis, dispatch |
| 20 | Qualidade final | a11y, desempenho, segurança, docs | bundle sem segredos, cabeçalhos, Lighthouse |
| 21 | Deploy | ambientes, agendas, runbook | env, smoke de staging |

5. Durante o trabalho, use os comandos: `/novo-kpi`, `/novo-conector`, `/testar`, `/verificar-fontes`, `/revisar`.

## Pontos a confirmar durante a construção
Os prompts mandam o Claude Code **gravar respostas reais** antes de codar cada conector. Atenção especial a:
- Comex Stat: nomes exatos de `details`, `filters` e `metrics`, e o código da URF de Itajaí (descobertos pela própria API).
- ANTAQ: nomes de arquivos e colunas da base para download.
- Portal Único: endpoints liberados para o seu perfil, valor do `Role-Type` e limites de consulta vigentes.
- Os dashboards usam **dados simulados** (armadores e terminais genéricos) até os dados reais da empresa entrarem.
