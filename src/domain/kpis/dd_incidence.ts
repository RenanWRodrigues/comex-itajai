import { ratio } from '../stats';
import { inPeriod } from '../time';
import type { ContainerRow, KpiMeta, KpiOpts, KpiResult } from '../types';
import { ddOf } from './shared';

export const meta = {
  id: 'dd_incidence',
  name: 'Incidência de D&D',
  unit: 'pct',
  better: 'lower',
  target: null,
  refDate: 'empty_returned_at',
  input: 'containers',
} as const satisfies KpiMeta;

/** Containers with excess > 0 ÷ containers whose use ended (empty returned) in the period. */
export function compute(rows: readonly ContainerRow[], opts: KpiOpts): KpiResult<{ with_excess: number }> {
  const closed = ddOf(rows, opts).filter(
    ({ row }) => row.discharged_at !== null && inPeriod(row.empty_returned_at, opts.from, opts.to),
  );
  const hit = closed.filter(({ dd }) => dd.excess > 0).length;
  return { value: ratio(hit, closed.length), n: closed.length, detail: { with_excess: hit } };
}
