import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { compute as ddCost } from './kpis/dd_cost';
import { simulateFreeTime } from './simulator';
import type { ContainerRow } from './types';

const tiers = [
  { from: 1, to: 5, rate_cents: 10_000 },
  { from: 6, to: null, rate_cents: 15_000 },
];
const box = (no: string, carrier: string, discharged: string, gateOut: string | null, returned: string | null, over: Partial<ContainerRow> = {}) => ({
  container_no: no,
  carrier_id: carrier,
  discharged_at: discharged,
  gate_out_at: gateOut,
  empty_returned_at: returned,
  free_days_demurrage: 7,
  free_days_detention: 7,
  free_mode: 'separate' as const,
  tariff_tiers: tiers,
  currency: 'USD' as const,
  ...over,
});

const containersFixture = [
  box('C1', 'C', '2026-11-01T10:00:00-03:00', '2026-11-15T10:00:00-03:00', '2026-11-25T10:00:00-03:00'), // dem 15 used, det 11
  box('C2', 'C', '2026-11-05T10:00:00-03:00', null, null), // open: demurrage running until today
  box('C3', 'C', '2026-11-02T10:00:00-03:00', '2026-11-20T10:00:00-03:00', '2026-11-22T10:00:00-03:00', { free_mode: 'combined', free_days_demurrage: 14 }),
  box('A1', 'A', '2026-11-01T10:00:00-03:00', '2026-11-20T10:00:00-03:00', '2026-11-21T10:00:00-03:00'),
  box('E1', 'C', '2026-11-01T10:00:00-03:00', '2026-11-20T10:00:00-03:00', '2026-11-21T10:00:00-03:00', { currency: 'EUR' }),
];
const P = { from: '2026-11-01', to: '2026-11-30', today: '2026-11-28T12:00:00-03:00' };

it('mais free time nunca aumenta o custo', () => {
  const base = simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 7 });
  const more = simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 10 });
  expect(more.cost_cents).toBeLessThanOrEqual(base.cost_cents);
});

it('reproduz o custo atual quando o free time é o do contrato', () => {
  const current = ddCost(containersFixture, P).value!;
  // C1 and C2 have 7 days of demurrage free time; C3 (combined) has 14: simulate only the separate ones' value…
  const same = simulateFreeTime(
    containersFixture.filter((c) => c.free_mode === 'separate'),
    { carrier: 'C', freeDays: 7, ...P },
  );
  expect(same.cost_cents).toBe(same.baseline_cents);
  expect(same.saving_cents).toBe(0);
  // …and the baseline of the whole set is exactly dd_cost of the period (US$ only, in cents).
  expect(simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 7, ...P }).baseline_cents).toBe(Math.round(current * 100));
});

describe('simulateFreeTime', () => {
  it('só muda o armador escolhido; outras moedas ficam fora do total em US$', () => {
    const r = simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 30, ...P });
    const onlyA = simulateFreeTime(
      containersFixture.filter((c) => c.carrier_id === 'A'),
      { carrier: 'C', freeDays: 30, ...P },
    );
    expect(r.cost_cents).toBeGreaterThanOrEqual(onlyA.cost_cents);
    expect(r.saving_cents).toBeGreaterThan(0);
    expect(r.other_currency_segments).toBeGreaterThan(0);
    expect(r.containers).toBe(4); // C1, C2, C3, E1
  });

  it('free time de detention separado e zero dias', () => {
    // Only separate-mode containers: freeDays 7 would also LOWER the combined container's 14 days.
    const separate = containersFixture.filter((c) => c.free_mode === 'separate');
    const detOnly = simulateFreeTime(separate, { carrier: 'C', freeDays: 7, detentionDays: 20, ...P });
    expect(detOnly.cost_cents).toBeLessThan(detOnly.baseline_cents);
    const zero = simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 0, detentionDays: 0, ...P });
    expect(zero.cost_cents).toBeGreaterThan(zero.baseline_cents);
    expect(zero.saving_cents).toBeLessThan(0);
  });

  it('carrier null aplica a todos; entrada inválida é recusada', () => {
    expect(simulateFreeTime(containersFixture, { carrier: null, freeDays: 60, detentionDays: 60, ...P }).cost_cents).toBe(0);
    // without detentionDays each container keeps its own detention free time
    expect(simulateFreeTime(containersFixture, { carrier: null, freeDays: 60, ...P }).cost_cents).toBeGreaterThan(0);
    expect(() => simulateFreeTime(containersFixture, { carrier: 'C', freeDays: -1 })).toThrow(/≥ 0/);
    expect(() => simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 2.5 })).toThrow(/inteiro/);
    expect(() => simulateFreeTime(containersFixture, { carrier: 'C', freeDays: 3, detentionDays: -2 })).toThrow(/detention/);
  });

  it('propriedade: custo não cresce quando o free time aumenta', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 20 }), (days, extra) => {
        const a = simulateFreeTime(containersFixture, { carrier: 'C', freeDays: days, detentionDays: days, ...P });
        const b = simulateFreeTime(containersFixture, { carrier: 'C', freeDays: days + extra, detentionDays: days + extra, ...P });
        return b.cost_cents <= a.cost_cents && b.excess_days <= a.excess_days;
      }),
    );
  });
});
