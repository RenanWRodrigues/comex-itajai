import { ratio } from '../stats';
import type { ComexRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { comexInPeriod, sum } from './shared';

export const meta = {
  id: 'share_itajai',
  name: 'Participação de Itajaí',
  unit: 'pct',
  better: 'higher',
  target: null,
  refDate: 'year_month',
  input: 'comex',
} as const satisfies KpiMeta;

/**
 * FOB of the Itajaí URF ÷ FOB Brazil. The rows must be all of Brazil for one flow (the query layer filters the
 * flow), and `opts.urf` is the code read from Comex Stat's /general/filters/urf (never hard-coded).
 * Without `opts.urf` the share is unknown → null.
 */
export function compute(rows: readonly ComexRow[], opts: KpiOpts): KpiResult<{ itajai: number; brazil: number }> {
  const base = comexInPeriod(rows, opts.from, opts.to);
  const brazil = sum(base, (r) => r.fob_usd);
  const itajai = sum(
    base.filter((r) => opts.urf !== undefined && r.urf === opts.urf),
    (r) => r.fob_usd,
  );
  return {
    value: opts.urf === undefined ? null : ratio(itajai, brazil),
    n: base.length,
    detail: { itajai, brazil },
  };
}
