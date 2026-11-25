# Prompt 13 — Camada de API (consultas filtradas e KPIs)

## Objetivo
Endpoints internos que os dashboards usam para refiltrar sem recarregar a página, sempre lendo do banco.

## Tarefas
1. `src/app/api/_lib/filters.ts`: Zod de filtros comuns (`flow`, `period` 30|90|180|custom com `from/to`, `carrier`, `terminal`,
   `port`, `route`) a partir de `searchParams`; erro 400 com mensagem em pt-BR.
2. Rotas (GET, `runtime = 'nodejs'`, `revalidate = 300`):
   - `/api/kpis?ids=otif,otd,…&<filtros>` → `{ [id]: { value, n, target, tone, p90? } }` (itera `domain/kpis/registry`).
   - `/api/routes` → agregação para o globo (porto, coords, TEUs, OTD, trânsito real × contratado, pontos de passagem).
   - `/api/demurrage/matrix` → armador × mês (US$), para as barras 3D.
   - `/api/demurrage/alerts` → contêineres em aberto ordenados por dias restantes.
   - `/api/stages` → médias por etapa e por canal; `/api/comex/*` → séries e agregados do Comex Stat; `/api/port-calls/*`.
   - `/api/health` → status do banco e frescor por fonte (público, sem dados sensíveis).
3. Autorização: todas exceto `/api/health` exigem sessão (prompt 19 cria a sessão; aqui use `requireUser()` stub).
4. `tone` calculado pela meta e polaridade do KPI (`good` ≥ meta, `warn` até 7 p.p. abaixo, `bad` abaixo disso; ajustável por KPI).

## Testes obrigatórios
```ts
// src/app/api/kpis/route.test.ts
import { GET } from './route';
import { withTestDb } from '@/db/testing';
it('devolve KPIs pedidos com tom pela meta', async () => withTestDb(async () => {
  const res = await GET(new Request('http://x/api/kpis?ids=otif,otd&flow=import&period=90'));
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(Object.keys(body)).toEqual(['otif', 'otd']);
  expect(['good', 'warn', 'bad']).toContain(body.otif.tone);
}));
it('rejeita filtro inválido com 400 em pt-BR', async () => {
  const res = await GET(new Request('http://x/api/kpis?period=7'));
  expect(res.status).toBe(400); expect((await res.json()).error).toMatch(/período/i);
});
```
```ts
// src/app/api/routes/route.test.ts
it('inclui pontos de passagem e coordenadas para cada porto', async () => { /* cada item tem path[0] = Itajaí e path.at(-1) = coords do porto */ });
```
```ts
// src/app/api/health/route.test.ts
it('não expõe dados sensíveis', async () => { const b = await (await GET()).text(); expect(b).not.toMatch(/token|cnpj|password/i); });
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(api): filtered KPI, routes, demurrage and health endpoints`.
