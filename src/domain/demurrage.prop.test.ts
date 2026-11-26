import { it } from 'vitest';
import fc from 'fast-check';
import { computeContainerDD, tieredCost } from './demurrage';
import { containerArb, tiersArb } from './testing/arbitraries';

it('custo nunca diminui quando os dias excedentes aumentam', () => {
  const tiers = [
    { from: 1, to: 5, rate_cents: 10000 },
    { from: 6, to: null, rate_cents: 15000 },
  ];
  fc.assert(fc.property(fc.nat(200), (n) => tieredCost(n + 1, tiers) >= tieredCost(n, tiers)));
});

it('custo é monotônico para quaisquer faixas válidas', () => {
  fc.assert(fc.property(tiersArb(), fc.nat(120), (tiers, n) => tieredCost(n + 1, tiers) >= tieredCost(n, tiers)));
});

it('mais free time nunca aumenta o excedente nem o custo de um contêiner', () => {
  fc.assert(
    fc.property(containerArb(), fc.integer({ min: 1, max: 10 }), (c, extra) => {
      const opts = { today: '2026-12-31T12:00:00-03:00' };
      const base = computeContainerDD(c, opts);
      const more = computeContainerDD(
        { ...c, free_days_demurrage: c.free_days_demurrage + extra, free_days_detention: c.free_days_detention + extra },
        opts,
      );
      return more.excess <= base.excess && more.cost_cents <= base.cost_cents;
    }),
  );
});

it('custo e excedente nunca são negativos', () => {
  fc.assert(
    fc.property(containerArb(), (c) => {
      const r = computeContainerDD(c, { today: '2026-12-31T12:00:00-03:00' });
      return r.excess >= 0 && r.cost_cents >= 0 && r.billed.every((s) => s.used >= 0);
    }),
  );
});
