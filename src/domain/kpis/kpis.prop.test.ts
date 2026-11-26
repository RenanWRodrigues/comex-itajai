import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { arbitraryFor, shipmentArb } from '../testing/arbitraries';
import { getKpi, kpiIds, kpis } from './registry';

const YEAR = { from: '2026-01-01', to: '2026-12-31', today: '2026-12-31T12:00:00-03:00' };
const all = kpiIds.map((id) => getKpi(id));

describe('propriedades da biblioteca de KPIs', () => {
  it('todo KPI percentual fica entre 0 e 1 ou é null', () => {
    // Prompt 04 version: every pct KPI that reads shipments, fed with coherent shipments.
    const pct = Object.values(kpis).filter((k) => k.meta.unit === 'pct' && k.meta.input === 'shipments');
    expect(pct.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(fc.array(shipmentArb(), { maxLength: 60 }), (rows) =>
        pct.every((k) => {
          const v = getKpi(k.meta.id as never).compute(rows as never, { from: '2026-01-01', to: '2026-12-31' }).value;
          return v === null || (v >= 0 && v <= 1);
        }),
      ),
    );
  });

  it.each(all.filter((k) => k.meta.unit === 'pct').map((k) => [k.meta.id, k] as const))(
    '%s fica entre 0 e 1 com as linhas do seu tipo',
    (_, k) => {
      fc.assert(
        fc.property(fc.array(arbitraryFor(k.meta.input), { maxLength: 40 }), (rows) => {
          const v = k.compute(rows as never, { ...YEAR, urf: '0927800' }).value;
          return v === null || (v >= 0 && v <= 1);
        }),
      );
    },
  );

  it.each(all.map((k) => [k.meta.id, k] as const))('%s nunca lança, nunca devolve NaN e n ≥ 0', (_, k) => {
    fc.assert(
      fc.property(fc.array(arbitraryFor(k.meta.input), { maxLength: 30 }), (rows) => {
        const r = k.compute(rows as never, YEAR);
        return (r.value === null || Number.isFinite(r.value)) && r.n >= 0;
      }),
      { numRuns: 60 },
    );
  });

  it.each(all.filter((k) => k.meta.unit === 'days' && k.meta.id !== 'transit_deviation' && k.meta.id !== 'dd_days').map((k) => [k.meta.id, k] as const))(
    '%s (prazo) nunca é negativo',
    (_, k) => {
      fc.assert(
        fc.property(fc.array(arbitraryFor(k.meta.input), { maxLength: 30 }), (rows) => {
          const r = k.compute(rows as never, YEAR);
          return r.value === null || r.value >= 0;
        }),
        { numRuns: 60 },
      );
    },
  );

  it('lista vazia → null em todo KPI que não é contagem', () => {
    for (const k of all) {
      const r = k.compute([], YEAR);
      if (k.meta.unit === 'count') expect(r.value, k.meta.id).toBe(0);
      else expect(r.value, k.meta.id).toBeNull();
    }
  });
});
