# Prompt 05 — Banco de dados, repositórios e dados simulados

## Objetivo
Criar o schema Drizzle, migrações, repositórios de leitura e um gerador de dados simulados determinístico que
reproduz o protótipo (mesmas distribuições) para desenvolvimento, testes e demonstração.

## Leia antes
`docs/ARCHITECTURE.md` (modelo de dados), `docs/SECURITY.md` (LGPD), gerador do protótipo em
`design-reference/comex-itajai-3d.html` (seção "dados simulados"), skill `testes`.

## Tarefas
1. `src/db/schema.ts` com as tabelas do diagrama + `comex_monthly`, `port_calls`, `fx_rates`, `ingestion_runs`,
   `data_quality_issues`, `alerts_sent`, `users`. Chaves naturais únicas (ex.: `container_no`, `declaration.number`,
   `comex_monthly(ym, flow, country, sh4, uf, urf, via)`). Dinheiro em `bigint` centavos + `currency`.
2. `src/db/client.ts`: Postgres (produção) ou PGlite (dev/test) conforme `DATABASE_URL` (`pglite://` → PGlite).
3. `src/db/testing.ts`: `createTestDb()` → PGlite em memória com migrações aplicadas.
4. Repositórios em `src/db/repos/*`: `shipments.list(filters)`, `containers.open()`, `containers.closedInPeriod()`,
   `declarations.byShipment()`, `invoices.list()`, `comex.aggregate(...)`, `portCalls.aggregate(...)`, `fx.ptaxOn(date)`,
   todos com filtros tipados (fluxo, período, armador, terminal, porto, rota).
5. Seeds fixos: `src/db/seed/ports.ts` (UN/LOCODE + lat/lon dos portos do protótipo, incluindo BRITJ Itajaí e BRNVT
   Navegantes), `routes.ts` (pontos de passagem do objeto `PORTS` do protótipo), `carriers.ts` (Armador A–F com free time
   e tarifas), `terminals.ts` (Terminal Norte/Sul).
6. `src/db/seed/simulate.ts` + `pnpm seed:sim`: gera 1.100 embarques, contêineres, declarações (canais ~85/8/6/1 na
   importação), eventos e faturas, com `rng` de semente 20261124, coerência temporal garantida e `source = 'sim'`.
7. Política de retenção: job `prune` remove dados operacionais além de `DATA_RETENTION_MONTHS`.

## Testes obrigatórios
```ts
// src/db/schema.test.ts
import { createTestDb } from './testing';
it('aplica todas as migrações em banco vazio', async () => {
  const db = await createTestDb();
  const r = await db.execute(`select count(*)::int as n from information_schema.tables where table_schema = 'public'`);
  expect((r.rows[0] as { n: number }).n).toBeGreaterThanOrEqual(14);
});
```
```ts
// src/db/seed/simulate.test.ts
import { simulate } from './simulate';
describe('simulação', () => {
  const a = simulate({ seed: 20261124, today: '2026-11-24' });
  it('é determinística', () => expect(simulate({ seed: 20261124, today: '2026-11-24' })).toEqual(a));
  it('respeita a ordem temporal de cada embarque', () => {
    for (const s of a.shipments) {
      if (s.atd && s.ata) expect(new Date(s.ata) > new Date(s.atd)).toBe(true);
      if (s.ata && s.delivered_at) expect(new Date(s.delivered_at) > new Date(s.ata)).toBe(true);
    }
  });
  it('usa só nomes genéricos de armadores e terminais', () => {
    expect(new Set(a.shipments.map(s => s.carrier_id))).toEqual(new Set(['A', 'B', 'C', 'D', 'E', 'F']));
  });
  it('gera canal verde em ~85% das declarações de importação', () => {
    const imp = a.declarations.filter(d => d.kind === 'DUIMP');
    const verde = imp.filter(d => d.channel === 'verde').length / imp.length;
    expect(verde).toBeGreaterThan(0.78); expect(verde).toBeLessThan(0.9);
  });
});
```
```ts
// src/db/repos/shipments.test.ts
import { createTestDb } from '../testing';
import { seedSimulated } from '../seed';
import { shipmentsRepo } from './shipments';
it('filtra por fluxo, período e armador', async () => {
  const db = await createTestDb(); await seedSimulated(db, { seed: 1, today: '2026-11-24' });
  const rows = await shipmentsRepo(db).list({ flow: 'import', from: '2026-09-01', to: '2026-11-24', carrier: 'B' });
  expect(rows.length).toBeGreaterThan(0);
  rows.forEach(r => { expect(r.flow).toBe('import'); expect(r.carrier_id).toBe('B'); });
});
it('upsert é idempotente', async () => {
  const db = await createTestDb(); await seedSimulated(db, { seed: 1, today: '2026-11-24' });
  const n1 = (await shipmentsRepo(db).list({})).length;
  await seedSimulated(db, { seed: 1, today: '2026-11-24' });
  expect((await shipmentsRepo(db).list({})).length).toBe(n1);
});
```

## Critérios de aceite
- `pnpm db:generate && pnpm db:migrate && pnpm seed:sim` funciona em banco limpo (PGlite e Postgres).
- KPIs do domínio calculados sobre o seed reproduzem a ordem de grandeza do protótipo (OTIF ~75–80%, OTD ~80%).

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(db): schema, repositories and deterministic simulation`.
