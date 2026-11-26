import type { Instant, KpiMeta, KpiOpts, KpiResult, ShipmentRow } from '../types';
import { durationKpi } from './shared';

export const meta = {
  id: 'stage_breakdown',
  name: 'Etapas',
  unit: 'days',
  better: 'lower',
  target: null,
  refDate: 'fim de cada etapa',
  input: 'shipments',
} as const satisfies KpiMeta;

type Milestone =
  | 'atd'
  | 'ata'
  | 'berthed_at'
  | 'discharged_at'
  | 'registered_at'
  | 'channel_at'
  | 'released_at'
  | 'gate_out_at'
  | 'delivered_at';

export const STAGES = [
  { id: 'transit', label: 'Trânsito', from: 'atd', to: 'ata' },
  { id: 'berth_wait', label: 'Espera', from: 'ata', to: 'berthed_at' },
  { id: 'discharge', label: 'Descarga', from: 'berthed_at', to: 'discharged_at' },
  { id: 'registration', label: 'Registro', from: 'discharged_at', to: 'registered_at' },
  { id: 'channel', label: 'Parametrização', from: 'registered_at', to: 'channel_at' },
  { id: 'release', label: 'Liberação', from: 'channel_at', to: 'released_at' },
  { id: 'pickup', label: 'Retirada', from: 'released_at', to: 'gate_out_at' },
  { id: 'delivery', label: 'Entrega', from: 'gate_out_at', to: 'delivered_at' },
] as const satisfies readonly { id: string; label: string; from: Milestone; to: Milestone }[];

export type StageId = (typeof STAGES)[number]['id'];

export type StageStat = {
  id: StageId;
  label: string;
  mean: number | null;
  p90: number | null;
  n: number;
  /** End timestamp in the period but no start: excluded from this stage's mean (a data-quality issue). */
  missing: number;
  invalid: number;
};

const at = (r: ShipmentRow, m: Milestone): Instant | null | undefined => r[m];

/**
 * Mean of each stage over the rows whose stage END falls in the period. A stage with a missing timestamp is
 * excluded from that stage's mean (never zero). `value` = sum of the stage means that have data.
 */
export function compute(
  rows: readonly ShipmentRow[],
  opts: KpiOpts,
): KpiResult<{ stages: StageStat[]; missing: number }> {
  const stages: StageStat[] = STAGES.map((s) => {
    const r = durationKpi(rows, (x) => at(x, s.from), (x) => at(x, s.to), opts);
    return {
      id: s.id,
      label: s.label,
      mean: r.value,
      p90: r.p90 ?? null,
      n: r.n,
      missing: r.detail!.missing,
      invalid: r.detail!.invalid,
    };
  });
  const measured = stages.filter((s) => s.mean !== null);
  return {
    value: measured.length ? measured.reduce((a, s) => a + s.mean!, 0) : null,
    n: Math.max(...stages.map((s) => s.n)),
    detail: { stages, missing: stages.reduce((a, s) => a + s.missing, 0) },
  };
}
