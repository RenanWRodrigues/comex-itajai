# Prompt 04 — Domínio, tempo, demurrage e biblioteca de KPIs

## Objetivo
Implementar as regras de negócio puras: tipos, fuso horário, cálculo de demurrage/detention e todos os KPIs de
`docs/KPIS.md`, guiados pelos vetores de teste.

## Leia antes
`docs/KPIS.md` (inteiro), skills `kpi-comex-maritimo` e `novo-kpi`, `.claude/skills/kpi-comex-maritimo/vectors/demurrage.json`.

## Tarefas
1. `src/domain/types.ts`: `Flow`, `ShipmentRow`, `ContainerRow`, `DeclarationRow`, `InvoiceRow`, `ComexRow`, `PortCallRow`,
   `TariffTier`, `KpiOpts { from, to, today?, threshold? }`, `KpiResult { value: number | null, n: number, detail? }`.
   Schemas Zod equivalentes em `src/domain/schemas.ts` (usados nos uploads e na API).
2. `src/domain/time.ts`: `localDate(ts)` (yyyy-MM-dd em America/Sao_Paulo), `daysBetweenLocal(a, b)`, `hoursBetween`,
   `toTz`, `inPeriod(date, from, to)`.
3. `src/domain/demurrage.ts`: `daysUsed`, `excessDays`, `tieredCost`, `freeDaysRemaining`, `atRisk`,
   `computeContainerDD(container, today)` com modos `separate` e `combined`.
4. KPIs (um arquivo cada, use o scaffold da skill `novo-kpi`): `otd`, `otif`, `schedule_reliability`, `rollover_rate`,
   `transit_real`, `transit_deviation`, `lead_time`, `berth_wait`, `dwell_time`, `clearance_time`, `stage_breakdown`,
   `channel_mix`, `dd_days`, `dd_cost`, `dd_cost_per_teu`, `free_time_usage`, `containers_at_risk`, `dd_incidence`,
   `fob`, `fob_yoy`, `share_itajai`, `price_per_kg`, `freight_share`, `hhi`, `volume_price_split`.
   Médias de prazo devolvem também `p90` e `n`.
5. `src/domain/headline.ts`: `buildHeadline(kpis, filters)` → frase-achado do título (ex.: "OTIF de 77,1% e US$ 82 mil em
   demurrage") e `worstRoute(routes)`; textos em pt-BR.
6. `src/domain/routes.ts`: agrega por porto de origem/destino (TEUs, OTD, trânsito médio vs contratado) para o globo.

## Testes obrigatórios
```ts
// src/domain/demurrage.test.ts
import { describe, it, expect, vi } from 'vitest';
import vectors from '../../.claude/skills/kpi-comex-maritimo/vectors/demurrage.json';
import { computeContainerDD } from './demurrage';
describe('demurrage — vetores de docs/KPIS.md', () => {
  it.each(vectors)('$id', v => {
    const r = computeContainerDD({
      discharged_at: v.discharged_at, gate_out_at: v.gate_out_at, empty_returned_at: null,
      free_days_demurrage: v.free_days, free_days_detention: 0, free_mode: 'separate', tariff_tiers: v.tiers,
    }, { today: v.today ?? '2026-11-30T12:00:00-03:00', threshold: v.threshold ?? 3 });
    expect(r.demurrage.used).toBe(v.expect.used);
    if ('excess' in v.expect) expect(r.demurrage.excess).toBe(v.expect.excess);
    if ('cost_cents' in v.expect) expect(r.demurrage.cost_cents).toBe(v.expect.cost_cents);
    if ('remaining' in v.expect) expect(r.demurrage.remaining).toBe(v.expect.remaining);
    if ('at_risk' in v.expect) expect(r.atRisk).toBe(v.expect.at_risk);
  });
  it('modo combinado usa um único free time (D5)', () => {
    const r = computeContainerDD({ discharged_at: '2026-11-01T08:00:00-03:00', gate_out_at: '2026-11-08T10:00:00-03:00',
      empty_returned_at: '2026-11-12T16:00:00-03:00', free_days_demurrage: 14, free_days_detention: 0, free_mode: 'combined',
      tariff_tiers: [{ from: 1, to: null, rate_cents: 10000 }] }, { today: '2026-11-30T12:00:00-03:00', threshold: 3 });
    expect(r.combined!.used).toBe(12); expect(r.combined!.excess).toBe(0);
  });
  it('detention conta da saída até a devolução do vazio (D7)', () => {
    const r = computeContainerDD({ discharged_at: '2026-11-05T08:00:00-03:00', gate_out_at: '2026-11-10T08:00:00-03:00',
      empty_returned_at: '2026-11-25T08:00:00-03:00', free_days_demurrage: 7, free_days_detention: 10, free_mode: 'separate',
      tariff_tiers: [{ from: 1, to: null, rate_cents: 8000 }] }, { today: '2026-11-30T12:00:00-03:00', threshold: 3 });
    expect(r.detention.used).toBe(16); expect(r.detention.excess).toBe(6); expect(r.detention.cost_cents).toBe(48000);
  });
});
```
```ts
// src/domain/demurrage.prop.test.ts
import fc from 'fast-check';
import { tieredCost } from './demurrage';
it('custo nunca diminui quando os dias excedentes aumentam', () => {
  const tiers = [{ from: 1, to: 5, rate_cents: 10000 }, { from: 6, to: null, rate_cents: 15000 }];
  fc.assert(fc.property(fc.nat(200), n => tieredCost(n + 1, tiers) >= tieredCost(n, tiers)));
});
```
```ts
// src/domain/kpis/otd.test.ts (exemplo do padrão; repita para cada KPI com os vetores O1–O4, S1–S2, H1, C1, P1)
import { describe, it, expect } from 'vitest';
import { compute } from './otd';
const base = { flow: 'import', qty_ordered: 100, qty_delivered: 100 } as const;
describe('otd', () => {
  it('no prazo quando entrega no mesmo dia local (O1)', () => {
    expect(compute([{ ...base, promised_date: '2026-11-10', delivered_at: '2026-11-10T22:00:00-03:00' } as never],
      { from: '2026-11-01', to: '2026-11-30' }).value).toBe(1);
  });
  it('atrasado após a meia-noite local (O2)', () => {
    expect(compute([{ ...base, promised_date: '2026-11-10', delivered_at: '2026-11-11T00:30:00-03:00' } as never],
      { from: '2026-11-01', to: '2026-11-30' }).value).toBe(0);
  });
  it('null sem entregas (O4)', () => expect(compute([], { from: '2026-11-01', to: '2026-11-30' }).value).toBeNull());
});
```
```ts
// src/domain/kpis/kpis.prop.test.ts
import fc from 'fast-check';
import { kpis } from './registry';
it('todo KPI percentual fica entre 0 e 1 ou é null', () => {
  const pct = Object.values(kpis).filter(k => k.meta.unit === 'pct');
  fc.assert(fc.property(fc.array(shipmentArb(), { maxLength: 60 }), rows =>
    pct.every(k => { const v = k.compute(rows, { from: '2026-01-01', to: '2026-12-31' }).value; return v === null || (v >= 0 && v <= 1); })));
});
// implemente shipmentArb() em src/domain/testing/arbitraries.ts com datas coerentes (atd < ata < delivered)
```
```ts
// src/domain/headline.test.ts
import { buildHeadline } from './headline';
it('monta o achado com OTIF e demurrage em pt-BR', () => {
  expect(buildHeadline({ otif: 0.771, dd_cost: 82_000 }, { days: 90 }).title).toBe('OTIF de 77,1% e US$ 82 mil em demurrage');
});
```

## Critérios de aceite
- Todos os vetores de `docs/KPIS.md` passam; cobertura de `src/domain` ≥ 90% (linhas e ramos).
- Nenhum KPI importa nada fora de `src/domain` e libs puras (teste de arquitetura verde).

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(domain): KPI library, demurrage engine and timezone utils`.
