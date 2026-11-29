# Design system Ylumora (dashboards)

Referências visuais: `design-reference/assets/site-ylumora.png` (site), `design-reference/comex-itajai-3d.html`
(torre de controle), `design-reference/globo-comercio-exterior-3d.html` (globo). Copie o visual, não o código inteiro.

## Tokens (`src/components/ui/tokens.ts` + CSS custom properties)
| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#04051A` | fundo base |
| `--ink` | `#F5F7FB` | texto principal |
| `--mut` | `#B4BCD6` | texto secundário |
| `--dim` | `#8F98B8` | notas, eixos |
| `--line` | `rgba(140,150,255,.2)` | bordas |
| `--cy` | `#22D3EE` | dentro da meta / positivo / destaque primário |
| `--vi` | `#8B5CF6` | atenção / neutro |
| `--mg` | `#EC4899` | fora da meta / negativo |
| `--au` | `#E8C26A` | referências (metas, linhas de teto), estimativas |
| `--ok` | `#34D399` | integração ativa |
| `--grad` | `linear-gradient(90deg,#22D3EE,#8B5CF6 55%,#EC4899)` | barras, números heroicos |
| `--grad-title` | `linear-gradient(90deg,#F43F8E,#8B5CF6 45%,#00C8FF 80%)` | 1 palavra do título |
| raio | 14 (cartão pequeno) · 18 (cartão) · 999 (pílula) | |
| vidro | `background: linear-gradient(180deg,rgba(14,16,52,.62),rgba(6,8,30,.72)); backdrop-filter: blur(14px)` | cartões |

Tokens de apoio (também em `tokens.ts`): `--line-soft`, `--warn-ink` `#B9A6FF` e `--bad-ink` `#FF7AB4` (versões de texto
de violeta/rosa), fundos de pílula, `--surface`, `--field` e `--grad-active` `#0E7490→#6D28D9` (botão ativo: o par do
protótipo `#22C5F0→#8B5CF6` com texto branco fica abaixo de AA).

**Contraste** (verificado em `src/components/ui/contrast.test.ts`): direto sobre o céu só `--ink` e `--mut`; `--dim` e as
cores semânticas só dentro de cartões, faixa de KPIs ou barra de filtros (sobre o brilho violeta ficam abaixo de 4,5:1).

Semântica de cor é **sempre** a mesma: ciano = bom, violeta = atenção, rosa = ruim. Nunca só cor: acompanhe com
texto ("meta 95%"), ícone ou posição.

## Tipografia
Inter (Google Fonts, `next/font`). Títulos 800, `letter-spacing:-.04em`, 28–46 px, `text-wrap:balance`.
Números de KPI 800, 19–28 px, `font-variant-numeric: tabular-nums`. Corpo 15–16 px. Mínimo 12,5 px.

**Sem salto de layout quando a fonte chega** (prompt 20, CLS do Lighthouse):
- A fonte fica em `src/app/_lib/font.ts` com `display: 'optional'` no build (com o *preload*, Inter chega antes da
  primeira pintura; se não chegar, a página fica com o fallback calibrado, sem trocar depois). O `next dev` usa
  `font.dev.ts` (`swap`) por um alias no `next.config.ts`, porque lá o CSS entra por JavaScript e o `optional` nunca
  aplicaria Inter.
- Larguras de texto em `em`/`px`/`%`, **nunca `ch`**: `ch` é a largura do "0" da fonte em uso e encolhia a coluna do
  título enquanto o fallback aparecia (712 px em vez de 828 px). `tokens.test.ts` bloqueia `ch` nos CSS.
- No Windows o Next 15 não gerava o *preload* da fonte (bug no caminho com barra invertida): `patches/next.patch`
  corrige; no Linux não muda nada.

## Fundo espacial (`<Sky />`)
Camadas fixas atrás do conteúdo (`position:fixed; z-index:0; pointer-events:none`):
1. Gradientes radiais: violeta (82% 12%), violeta claro (98% 38%), azul (40% 42%), azul (5% 75%), índigo (60% 70%) sobre `linear-gradient(#05061C,#080A2C,#04051A)`.
2. Canvas de estrelas com semente fixa (≈ 1 estrela a cada 1.400 px²), redesenhado no resize.
3. SVG de órbitas (2 elipses inclinadas, gradiente ciano→azul→violeta, 1,6 px) + 4 galáxias (elipses com gradiente radial) + 1 estrela brilhante.
4. Horizonte do planeta: elipse 160vw × 120vh com `top: 86vh`, borda de luz azul (`box-shadow`).
Alternativa para relatórios estáticos: `design-reference/assets/fundo-ylumora-1920x1080.png`.

## Componentes base
`Card`, `Kpi` (rótulo, valor, nota com semântica), `Pill` (good/warn/bad), `SegmentedControl`, `Select`, `Table`
(números à direita, `tabular-nums`, versão empilhada < 600 px), `Legend`, `Tooltip`, `EmptyState`, `ErrorState`,
`Skeleton`, `SourceBadge` ("ao vivo" / "referência" / "exemplo"), `Logo` (PNG transparente).

## Gráficos 2D (`src/components/charts`)
Leitura exata que acompanha cada 3D. Só d3-scale/d3-shape/d3-array (nada de biblioteca de gráficos pronta); catálogo
com valores fixos em `/_design` ("Gráficos 2D").

| Componente | Para quê | Detalhes |
|---|---|---|
| `LineChart` | série temporal (dias "AAAA-MM-DD" ou meses "AAAA-MM") | linha de meta dourada tracejada, marcação de evento, base 100 (`rebase`), tooltip com o ponto mais próximo, legenda em texto com 2+ séries |
| `BarList` | ranking horizontal | rótulo + nota, valor exato à direita; cor pelo tom ou gradiente da marca |
| `StackedBar` | participação em uma barra (canais) | legenda com rótulo, % e contagem |
| `StageBars` | etapas do lead time | média em gradiente + p90 como traço dourado; etapa sem dado mostra "—" |
| `Gantt` | um embarque por etapa | etapa acima do SLA fica rosa com "+N dias" (`data-late="true"`); etapa em aberto hachurada até agora |
| `Sparkline` | tendência ao lado do KPI | sem eixos, último ponto marcado |
| `DonutLite` | participação com **≤ 4 fatias** | acima disso as menores viram "Outros"; número no centro |
| `DataTable` | tabela ordenável | clique/Enter no cabeçalho (`aria-sort`), números à direita, vazios por último; < 600 px vira blocos e os cabeçalhos ficam como botões de ordenar |

Regras
- Largura real por `ResizeObserver` (`useWidth`); SVG com `width="100%"` + `viewBox`, então cabe na caixa antes de
  medir. Abaixo de **520 px**: menos ticks (3 em vez de 6/5) e rótulo das barras acima da trilha (container query).
- Tooltip sempre dentro da área do gráfico (`placeTooltip`) e `aria-hidden`: os mesmos valores estão no resumo e na
  tabela ao lado.
- Todo gráfico é `role="img"` com `aria-label` que resume os valores (primeiro, último, mínimo, máximo, meta,
  etapas estouradas). Estado vazio com texto, nunca um gráfico em branco nem zeros inventados.
- Cores pela semântica (classes `good`/`warn`/`bad`/`ref` ou a ordem ciano → violeta → rosa → dourado para séries),
  sempre com texto junto.

## Layout
Largura máx. 1360 px, grade de 12 colunas com `minmax(0,1fr)`, espaçamento 14 px. Cabeçalho (logo + título da
página) → título-achado (frase com o número principal) → barra de filtros → faixa de KPIs → linhas de cartões.
Abaixo de 1080 px as linhas viram 1 coluna; abaixo de 640 px KPIs em 2 colunas.

## 3D
- Todo 3D usa `src/lib/lite3d`; nada de WebGL obrigatório.
- Rotação automática lenta; pausa ao interagir e retoma após 4 s parado; botão Pausar/Girar sempre visível.
- `prefers-reduced-motion`: sem rotação e sem partículas.
- Rótulos nunca se sobrepõem (colisão) e nunca saem do canvas.
- Tooltip ao passar o mouse; equivalente em tabela ao lado ou abaixo.
- Cores das rotas e barras seguem a semântica de meta.

## Textos
- Título da página é o **achado** ("OTIF de 77,1% e US$ 82 mil em demurrage"), recalculado com os filtros.
- Números em pt-BR (`1.366`, `77,1%`, `US$ 82 mil`, `R$ 0,47 mi`), datas `dd/MM/yyyy`.
