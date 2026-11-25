# Prompt 07 — Conector Comex Stat (exportações e importações)

## Objetivo
Ingerir estatísticas oficiais de comércio exterior (Brasil, Santa Catarina e URF de Itajaí) para as páginas `/brasil`
e `/porto`, com descoberta automática de códigos e respeito ao limite de requisições.

## Leia antes
`docs/DATA_SOURCES.md` §1, skill `conector-api`, `docs/KPIS.md` (seção Comércio exterior).

## Tarefas
1. Descoberta e fixtures: `pnpm fixtures:record --source=comexstat` gravando `/general/details`, `/general/metrics`,
   `/general/filters`, `/general/filters/urf`, `/general/dates/updated` e 3 consultas pequenas em `/general` e `/cities`.
   Confirme nomes de `details`, `filters` e `metrics` e atualize `docs/DATA_SOURCES.md` se divergirem.
2. `schema.ts`: Zod para as respostas (lista de registros com colunas dos details + métricas numéricas/strings).
3. `client.ts`: `queryGeneral(body)`, `queryCities(body)`, `lastUpdate()`, `filterValues(name)`; retry `{ max: 5, minDelayMs: 10_000, on: [429, 502, 503, 504] }`,
   `rateLimit: { requestsPerMinute: 6 }`, timeout 120 s.
4. `codes.ts`: resolve e cacheia (tabela `ref_codes`) o código da URF do Porto de Itajaí, do município de Itajaí e da UF SC
   a partir de `filterValues` — nunca código fixo no código.
5. `ingest.ts` (incremental):
   - Brasil: fluxo × ano, `details: ['country','heading','via','urf','state']` quebrando por ano para não exceder o limite.
   - Itajaí: filtro pela URF de Itajaí (e Navegantes, se houver URF própria) com `monthDetail: true`.
   - Município: `/cities` para Itajaí e Navegantes.
   - Janela: do último `ym` em banco − 2 meses (revisões) até o mês publicado (`lastUpdate`).
   - Upsert em `comex_monthly` por chave natural; `ingestion_runs`.
6. `map.ts`: converte strings numéricas, `ym` no formato `YYYY-MM`, normaliza nomes de país e SH4.

## Testes obrigatórios
```ts
// src/connectors/comexstat/contract.test.ts
import general from '../../../tests/fixtures/comexstat/general-import-itajai.json';
import { GeneralResponse } from './schema';
it('fixture gravada continua válida no schema', () => { expect(() => GeneralResponse.parse(general)).not.toThrow(); });
```
```ts
// src/connectors/comexstat/map.test.ts
import { mapGeneral } from './map';
it('converte números em texto, mês e chaves', () => {
  const rows = mapGeneral({ data: { list: [{ year: '2026', monthNumber: '10', country: 'China', headingCode: '8517',
    via: 'MARITIMA', metricFOB: '123456', metricKG: '7890' }] } } as never, { flow: 'import' });
  expect(rows[0]).toMatchObject({ ym: '2026-10', flow: 'import', fob_usd: 123456, kg: 7890 });
});
it('descarta linhas sem métrica e registra problema de qualidade', () => {
  const issues: unknown[] = [];
  mapGeneral({ data: { list: [{ year: '2026', monthNumber: '10' }] } } as never, { flow: 'export', onIssue: i => issues.push(i) });
  expect(issues).toHaveLength(1);
});
```
```ts
// src/connectors/comexstat/client.test.ts — use o template da skill: 200, 429 (10 s), 503, schema inválido, timeout
```
```ts
// src/connectors/comexstat/ingest.test.ts
import { createTestDb } from '@/db/testing';
import { ingestComexStat } from './ingest';
import { mockComexStat } from './testing/msw';
it('ingestão é incremental e idempotente', async () => {
  const db = await createTestDb(); const srv = mockComexStat(); srv.listen();
  await ingestComexStat(db, { now: '2026-11-24' });
  const n1 = await db.execute('select count(*)::int n from comex_monthly');
  await ingestComexStat(db, { now: '2026-11-24' });
  const n2 = await db.execute('select count(*)::int n from comex_monthly');
  expect(n2.rows[0]).toEqual(n1.rows[0]);
  srv.close();
});
it('resolve a URF de Itajaí pela API, sem código fixo', async () => { /* espiar filterValues('urf') e checar uso no body */ });
```
```ts
// tests/live/comexstat.test.ts (só nightly)
import { lastUpdate, queryGeneral } from '@/connectors/comexstat/client';
it('API real responde e bate com o schema', async () => {
  const d = await lastUpdate(); expect(d).toMatch(/^\d{4}-\d{2}/);
  await expect(queryGeneral({ flow: 'export', monthDetail: false, period: { from: '2026-01', to: '2026-01' }, filters: [], details: ['country'], metrics: ['metricFOB'] })).resolves.toBeDefined();
}, 180_000);
```

## Critérios de aceite
- `pnpm ingest --source=comexstat` popula `comex_monthly` para Brasil, SC e Itajaí sem estourar 429 (logs mostram esperas).
- KPIs `fob`, `fob_yoy`, `share_itajai`, `hhi`, `price_per_kg`, `freight_share` calculam sobre os dados ingeridos.

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(connectors): Comex Stat ingestion with code discovery`.
