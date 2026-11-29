# Estratégia de testes

## Pirâmide
| Camada | Ferramenta | Onde | O que prova |
|---|---|---|---|
| Unitário | Vitest | `src/**/*.test.ts` | regras puras: KPIs, datas, demurrage, matemática 3D, parsers |
| Propriedade | fast-check | `src/domain/**/*.prop.test.ts` | invariantes (0 ≤ OTD ≤ 1; custo monotônico em dias; projeção 3D inversível) |
| Contrato | Vitest + Zod + fixtures | `src/connectors/**/contract.test.ts` | resposta gravada da API passa no schema e no mapeamento |
| Integração HTTP | Vitest + MSW 2 | `src/connectors/**/client.test.ts` | retry 429, timeout, paginação, autenticação |
| Integração banco | Vitest + PGlite | `src/db/**/*.test.ts`, `src/jobs/**/*.test.ts` | migrações, upsert idempotente, ingestão ponta a ponta |
| Componente | Testing Library | `src/components/**/*.test.tsx` | renderização, estados vazio/erro, acessibilidade básica |
| E2E | Playwright | `e2e/*.spec.ts` | filtros recalculam KPIs, navegação, upload CSV |
| Visual | Playwright screenshots | `e2e/visual/*.spec.ts` | fundo Ylumora, layout, 3D renderizado (tolerância 2%). Sempre em Linux: `pnpm test:visual` usa a imagem `mcr.microsoft.com/playwright` via Docker fora do Linux, e o CI roda na mesma imagem |
| A11y | @axe-core/playwright | `e2e/a11y.spec.ts` | zero violações sérias/críticas |
| Ao vivo | Vitest (`--project live`) | `tests/live/*.test.ts` | APIs reais ainda batem com o schema (nightly) |

## Metas de cobertura (falham o CI)
`src/domain` ≥ 90% linhas e ramos · `src/connectors` ≥ 85% · `src/lib/lite3d` ≥ 80% · total ≥ 80%.

## Convenções
- Nome: `describe('<unidade>')` + `it('<comportamento esperado> quando <condição>')`, em português.
- Relógio: `vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-24T12:00:00-03:00'))` em testes de data.
- Aleatoriedade: geradores com semente; nada de `Math.random` em código testado (injete `rng`).
- Fixtures: `tests/fixtures/<fonte>/<caso>.json`, gravadas com `pnpm fixtures:record`, **anonimizadas** (Siscomex:
  troque números de declaração, CNPJ e nomes). Nunca grave token, cookie ou certificado.
- Banco: cada teste cria um PGlite novo com migrações (`createTestDb()`), sem estado compartilhado. Para ser rápido,
  cada worker migra um banco-modelo uma vez e cada `createTestDb()` sobe um banco **novo** a partir do snapshot dele
  (~0,3 s em vez de 1–2 s). Os testes de `src/db` e `src/jobs` rodam no projeto Vitest `db` (até 3 workers, depois de
  `unit` e `dom`), porque o PGlite é WASM de uma thread e muitos em paralelo disputam a CPU. Teste que carrega a
  simulação inteira usa `{ timeout: SEED_TIMEOUT }`.
- API (`src/app/api`, também no projeto `db`): o handler é chamado direto (`await GET(apiRequest('/api/kpis?…'))`).
  `withTestDb(fn)` deixa o banco do teste como banco da aplicação (`getDb()`) enquanto `fn` roda; testes só de leitura
  usam `seededApiDb()` (um banco com a simulação por arquivo); `apiRequest(path, role)` manda o cookie do login de
  desenvolvimento (`null` = sem sessão) e `installBrokenDb(msg)` simula banco quebrado para os caminhos 500/503
  (`src/app/api/_lib/testing`). `server-only` vira módulo vazio no Vitest (alias em `vitest.config.mts`).
- `next dev` nos e2e: `next.config.ts` mantém todas as rotas compiladas (`onDemandEntries`); o padrão (5 rotas, 60 s)
  recompilava páginas e APIs no meio dos testes (esperas de 15 s batiam em recompilações de 17–40 s). Se o Next se
  reiniciar perto do limite de memória ("approaching the used memory threshold"), o banco `pglite://memory` volta vazio e
  as sessões somem: o aquecimento (`e2e/global-setup.ts`) refaz o login nesse caso, e cada teste chama `loginAs` de novo.
- E2E com login: `loginAs(page, 'admin' | 'viewer')` (`e2e/auth.ts`) abre uma sessão Auth.js de verdade no banco do
  servidor de teste via `/api/dev/login`, pelo `page.request` (o cookie entra no contexto sem navegar). Cenários de
  teste que precisam de dados no banco do servidor usam `/api/dev/fixtures` (só desenvolvimento, só admin). Nos
  testes de API, `apiRequest(path, role)` manda a sessão de `TEST_SESSIONS`, aberta em todo banco de `withTestDb`/
  `seededApiDb`. O servidor do Playwright usa `DATABASE_URL=pglite://memory` (banco novo por rodada,
  migrado e semeado por `src/db/app.ts`) e `APP_NOW=2026-11-24T12:00:00-03:00` (relógio da aplicação no dia da
  semente: os screenshots dos painéis não mudam com a data). O aquecimento (`e2e/global-setup.ts`) abre também as
  rotas de admin e os painéis já logado, o que prepara o banco.
- Screenshots (`e2e/visual`): `stylePath: 'e2e/visual/screenshot.css'` esconde o selo de ferramentas do `next dev`
  (não é nossa interface e a contagem de "issues" varia na partida fria); erros de console são verificados nos specs
  funcionais. `--update-snapshots` só regrava imagens que falham a comparação — diferença abaixo da tolerância (2%)
  mantém a antiga; para refazer de verdade, apague a pasta da spec antes. Coloque o arquivo antes da flag:
  `pnpm test:visual e2e/visual/paginas.spec.ts --update-snapshots`.
- Painéis com 3D fora da tela: em `?static=1` o motor desenha mesmo sem o canvas estar visível (screenshot de página
  inteira não rola a página).
- Proibido: `.only`, `.skip` sem issue vinculada, `sleep` real (use timers falsos), rede real fora de `tests/live`.

## Como testar o 3D
1. **Matemática** (unitário): `project()`/`unproject()` inversíveis; ponto central visível; ponto antípoda invisível;
   `densify()` mantém extremos e distância angular; `decodeWorld()` com fixture TopoJSON pequena.
2. **Canvas** (componente, `vitest-canvas-mock` ou `@napi-rs/canvas`): renderiza sem exceção com dados vazios, 1 rota, 50 rotas.
3. **Pixel** (Playwright): após render, `getImageData` no centro do globo ≠ cor do fundo; pixel no canto = fundo.
4. **Visual**: screenshot do card com rotação pausada (`?static=1` congela tempo e ângulo).
5. **Desempenho**: frame do globo < 16 ms em média (Playwright `performance.now()` em 120 frames, CI tolerância 25 ms).

## CI (GitHub Actions `ci.yml`)
lint → typecheck → test (cobertura) → build → e2e + a11y + visual (Chromium) → upload de relatórios.
`nightly.yml`: `pnpm test:live` + ingestão em homologação; abre issue automática se um contrato quebrar.
