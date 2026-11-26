import type { ContainerRow, Currency, KpiMeta, KpiOpts, KpiResult } from '../types';
import { billedInPeriod, ddOf } from './shared';

export const meta = {
  id: 'dd_cost',
  name: 'Custo de D&D',
  unit: 'usd',
  better: 'lower',
  target: null,
  refDate: 'fim do período de uso',
  input: 'containers',
} as const satisfies KpiMeta;

export type DDCostDetail = {
  /** Integer cents per contract currency (CLAUDE.md rule 5). */
  by_currency_cents: Partial<Record<Currency, number>>;
  provisional_usd_cents: number;
  /** Amounts in other currencies are NOT in `value` until FX conversion (domain/fx.ts, prompt 09). */
  has_other_currencies: boolean;
};

/** Sum of calculated D&D cost of the segments ending in the period. `value` in US$ (units, not cents). */
export function compute(rows: readonly ContainerRow[], opts: KpiOpts): KpiResult<DDCostDetail> {
  const by: Partial<Record<Currency, number>> = {};
  let provisional = 0;
  let n = 0;
  for (const { dd } of ddOf(rows, opts)) {
    const segs = billedInPeriod(dd, opts);
    if (!segs.length) continue;
    n++;
    for (const s of segs) {
      by[dd.currency] = (by[dd.currency] ?? 0) + s.cost_cents;
      if (s.open && dd.currency === 'USD') provisional += s.cost_cents;
    }
  }
  const usd = by.USD ?? 0;
  return {
    value: n ? usd / 100 : null,
    n,
    detail: {
      by_currency_cents: by,
      provisional_usd_cents: provisional,
      has_other_currencies: Object.keys(by).some((c) => c !== 'USD'),
    },
  };
}
