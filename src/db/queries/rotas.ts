/**
 * Everything /rotas shows (numbers; the UI formats). The globe always shows every route of the period (so a port can
 * be picked and unpicked); the KPIs, matrix, ranking, histogram and late vessels follow the selected port too.
 */
import { compute as rolloverRate } from '@/domain/kpis/rollover_rate';
import { compute as scheduleReliability } from '@/domain/kpis/schedule_reliability';
import { compute as transitDeviation } from '@/domain/kpis/transit_deviation';
import { kpiTone, type KpiTone } from '@/domain/kpis/tone';
import { meta as reliabilityMeta } from '@/domain/kpis/schedule_reliability';
import { meta as rolloverMeta } from '@/domain/kpis/rollover_rate';
import type { RotasFilters } from '@/domain/pageFilters';
import { carrierRanking, carrierRouteMatrix, deviationHistogram, lateVessels, type CarrierRank, type HistogramBin, type LateVessel, type MatrixCell } from '@/domain/routeViews';
import { counterpart, departedVolume, dominantSource } from '@/domain/routes';
import { addDaysLocal, todayLocal } from '@/domain/time';
import type { Db } from '../client';
import { referenceRepo } from '../repos/reference';
import { shipmentsRepo } from '../repos/shipments';
import { routesView, type RoutesResponse } from './views';

export const LATE_ROWS = 30;

export type RotasData = {
  filters: RotasFilters;
  period: { from: string; to: string };
  kpis: {
    schedule_reliability: { value: number | null; n: number; tone: KpiTone };
    transit_deviation: { value: number | null; p90: number | null; n: number };
    rollover_rate: { value: number | null; n: number; tone: KpiTone };
    volume: { teus: number; shipments: number };
  };
  /** Every route of the period (globe and port buttons), regardless of the selected port. */
  routes: RoutesResponse;
  matrix: MatrixCell[];
  ranking: CarrierRank[];
  histogram: HistogramBin[];
  late: LateVessel[];
  late_total: number;
  carriers: { id: string; name: string }[];
  source: 'sim' | 'live' | null;
};

export async function rotasData(db: Db, f: RotasFilters, now: Date): Promise<RotasData> {
  const to = todayLocal(now);
  const from = addDaysLocal(to, -(f.period - 1));
  const opts = { from, to, today: now.toISOString() };
  const [all, carriers] = await Promise.all([
    shipmentsRepo(db).list({ from, to, ...(f.flow !== 'all' ? { flow: f.flow } : {}), ...(f.carrier ? { carrier: f.carrier } : {}) }),
    referenceRepo(db).carriers(),
  ]);
  const rows = f.port ? all.filter((r) => counterpart(r) === f.port) : all;
  const routes = await routesView(db, all, { from, to }, now);
  const rel = scheduleReliability(rows, opts);
  const dev = transitDeviation(rows, opts);
  const roll = rolloverRate(rows, opts);
  const late = lateVessels(rows, opts);
  return {
    filters: f,
    period: { from, to },
    kpis: {
      schedule_reliability: { value: rel.value, n: rel.n, tone: kpiTone(reliabilityMeta, rel.value) },
      transit_deviation: { value: dev.value, p90: dev.p90 ?? null, n: dev.n },
      rollover_rate: { value: roll.value, n: roll.n, tone: kpiTone(rolloverMeta, roll.value) },
      volume: departedVolume(rows, opts),
    },
    routes,
    matrix: carrierRouteMatrix(rows, opts),
    ranking: carrierRanking(rows, opts),
    histogram: deviationHistogram(rows, opts),
    late: late.slice(0, LATE_ROWS),
    late_total: late.length,
    carriers: carriers.map((c) => ({ id: c.id, name: c.name })),
    source: dominantSource(rows.map((r) => r.source)),
  };
}
