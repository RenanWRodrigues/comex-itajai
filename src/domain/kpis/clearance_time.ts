import type { DeclarationRow, KpiMeta, KpiOpts } from '../types';
import { durationKpi } from './shared';

export const meta = {
  id: 'clearance_time',
  name: 'Desembaraço',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'released_at',
  input: 'declarations',
} as const satisfies KpiMeta;

/** released_at − registered_at per declaration (DUIMP/DI/DU-E). */
export const compute = (rows: readonly DeclarationRow[], opts: KpiOpts) =>
  durationKpi(rows, (r) => r.registered_at, (r) => r.released_at, opts);
