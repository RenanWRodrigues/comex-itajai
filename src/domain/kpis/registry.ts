// KPI registry: one entry per file of src/domain/kpis (docs/KPIS.md). Keep the order of the document.
import * as otd from './otd';
import * as otif from './otif';
import * as scheduleReliability from './schedule_reliability';
import * as rolloverRate from './rollover_rate';
import * as transitReal from './transit_real';
import * as transitDeviation from './transit_deviation';
import * as leadTime from './lead_time';
import * as berthWait from './berth_wait';
import * as berthStay from './berth_stay';
import * as dwellTime from './dwell_time';
import * as clearanceTime from './clearance_time';
import * as stageBreakdown from './stage_breakdown';
import * as channelMix from './channel_mix';
import * as ddDays from './dd_days';
import * as ddCost from './dd_cost';
import * as ddCostPerTeu from './dd_cost_per_teu';
import * as freeTimeUsage from './free_time_usage';
import * as containersAtRisk from './containers_at_risk';
import * as ddIncidence from './dd_incidence';
import * as fob from './fob';
import * as fobYoy from './fob_yoy';
import * as shareItajai from './share_itajai';
import * as pricePerKg from './price_per_kg';
import * as freightShare from './freight_share';
import * as hhi from './hhi';
import * as volumePriceSplit from './volume_price_split';
import type { KpiInputs, KpiMeta, KpiOpts, KpiResult } from '../types';

export const kpis = {
  otd,
  otif,
  schedule_reliability: scheduleReliability,
  rollover_rate: rolloverRate,
  transit_real: transitReal,
  transit_deviation: transitDeviation,
  lead_time: leadTime,
  berth_wait: berthWait,
  berth_stay: berthStay,
  dwell_time: dwellTime,
  clearance_time: clearanceTime,
  stage_breakdown: stageBreakdown,
  channel_mix: channelMix,
  dd_days: ddDays,
  dd_cost: ddCost,
  dd_cost_per_teu: ddCostPerTeu,
  free_time_usage: freeTimeUsage,
  containers_at_risk: containersAtRisk,
  dd_incidence: ddIncidence,
  fob,
  fob_yoy: fobYoy,
  share_itajai: shareItajai,
  price_per_kg: pricePerKg,
  freight_share: freightShare,
  hhi,
  volume_price_split: volumePriceSplit,
} as const;

export type KpiId = keyof typeof kpis;

export const kpiIds = Object.keys(kpis) as KpiId[];

export function isKpiId(id: string): id is KpiId {
  return Object.hasOwn(kpis, id);
}

/** Uniform view of a KPI, whatever row type it reads. */
export type AnyKpi = {
  meta: KpiMeta;
  compute: (rows: readonly never[], opts: KpiOpts) => KpiResult<unknown>;
};

export function getKpi(id: KpiId): AnyKpi {
  return kpis[id] as unknown as AnyKpi;
}

/** Computes a KPI feeding it the row list its `meta.input` names (missing list = no rows). */
export function computeKpi(id: KpiId, inputs: KpiInputs, opts: KpiOpts): KpiResult<unknown> {
  const k = getKpi(id);
  const rows = (inputs[k.meta.input] ?? []) as readonly never[];
  return k.compute(rows, opts);
}
