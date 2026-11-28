/**
 * Everything /prazos shows (numbers; the UI formats): lead time and clearance KPIs, stages (mean, p90) and the
 * stage × week grid of the 3D surface, customs channels, and the 20 slowest shipments with the stage to blame.
 */
import { compute as channelMix, type ChannelStat } from '@/domain/kpis/channel_mix';
import { compute as clearanceTime } from '@/domain/kpis/clearance_time';
import { compute as dwellTime } from '@/domain/kpis/dwell_time';
import { compute as leadTime } from '@/domain/kpis/lead_time';
import { STAGES, type StageStat } from '@/domain/kpis/stage_breakdown';
import { compute as stageBreakdown } from '@/domain/kpis/stage_breakdown';
import { slowestShipments, stageWeekGrid, weeksOf, type SlowShipment, type Week } from '@/domain/leadViews';
import type { PrazosFilters } from '@/domain/pageFilters';
import { dominantSource } from '@/domain/routes';
import { addDaysLocal, todayLocal } from '@/domain/time';
import type { Channel } from '@/domain/types';
import type { Db } from '../client';
import { containersRepo } from '../repos/containers';
import { declarationsRepo } from '../repos/declarations';
import { referenceRepo } from '../repos/reference';
import { shipmentsRepo } from '../repos/shipments';

export const SLOW_ROWS = 20;

export type PrazosData = {
  filters: PrazosFilters;
  period: { from: string; to: string };
  /** "Now" of the data (open stages in the Gantt end here). */
  now: string;
  kpis: {
    lead_time: { value: number | null; p90: number | null; n: number };
    clearance_time: { value: number | null; p90: number | null; n: number };
    green_share: number | null;
    red_days: number | null;
    dwell_time: { value: number | null; p90: number | null; n: number };
  };
  stages: StageStat[];
  weeks: Week[];
  /** grid[j][i]: mean days of stage j (journey order) ending in week i; null = no measured stage. */
  grid: (number | null)[][];
  stageLabels: string[];
  channels: Record<Channel, ChannelStat>;
  declarations: number;
  slowest: SlowShipment[];
  carriers: { id: string; name: string }[];
  source: 'sim' | 'live' | null;
};

export async function prazosData(db: Db, f: PrazosFilters, now: Date): Promise<PrazosData> {
  const to = todayLocal(now);
  const from = addDaysLocal(to, -(f.period - 1));
  const today = now.toISOString();
  const opts = { from, to, today };
  const filters = { from, to, ...(f.flow !== 'all' ? { flow: f.flow } : {}), ...(f.carrier ? { carrier: f.carrier } : {}) };
  const [shipments, declarations, containers, carriers] = await Promise.all([
    shipmentsRepo(db).list(filters),
    declarationsRepo(db).list(filters),
    containersRepo(db).forPeriod(filters),
    referenceRepo(db).carriers(),
  ]);
  const lt = leadTime(shipments, opts);
  const ct = clearanceTime(declarations, opts);
  const dw = dwellTime(containers, opts);
  const ch = channelMix(declarations, opts);
  const weeks = weeksOf(from, to);
  return {
    filters: f,
    period: { from, to },
    now: today,
    kpis: {
      lead_time: { value: lt.value, p90: lt.p90 ?? null, n: lt.n },
      clearance_time: { value: ct.value, p90: ct.p90 ?? null, n: ct.n },
      green_share: ch.value,
      red_days: ch.detail!.channels.vermelho.clearance_days,
      dwell_time: { value: dw.value, p90: dw.p90 ?? null, n: dw.n },
    },
    stages: stageBreakdown(shipments, opts).detail!.stages,
    weeks,
    grid: stageWeekGrid(shipments, weeks, today),
    stageLabels: STAGES.map((s) => s.label),
    channels: ch.detail!.channels,
    declarations: ch.n,
    slowest: slowestShipments(shipments, opts, SLOW_ROWS),
    carriers: carriers.map((c) => ({ id: c.id, name: c.name })),
    source: dominantSource(shipments.map((s) => s.source)),
  };
}
