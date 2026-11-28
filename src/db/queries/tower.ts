/**
 * Everything the control tower page (/) shows for one set of filters, as numbers (the UI formats). Used by the
 * Server Component for the first render and by GET /api/torre when the filters change, so both always agree.
 *
 * - KPIs over rows the database filtered (flow, period, carrier); "Desembaraço (importação)" always over imports.
 * - Demurrage also in reais: each segment by the PTAX of its end date (domain/demurrageViews.ddCostBrl).
 * - 3D bars: carrier × the last 6 months, filtered by flow only — fixed axes, so filters never rebuild the scene.
 * - Free-time alerts: containers are import-only; the export flow gets an explicit empty state in the UI.
 */
import { DEFAULT_RISK_THRESHOLD } from '@/domain/demurrage';
import { ddCostBrl } from '@/domain/demurrageViews';
import type { KpiTone } from '@/domain/kpis/tone';
import { departedVolume, dominantSource, worstRoute, type RouteAgg } from '@/domain/routes';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { firstOfMonthBack, type TowerFilters } from '@/domain/towerFilters';
import type { LocalDate } from '@/domain/types';
import type { Db } from '../client';
import type { Filters } from '../filters';
import { fxRepo } from '../repos/fx';
import { referenceRepo } from '../repos/reference';
import { loadKpiInputs } from './kpiInputs';
import { freeTimeView, kpiValuesFrom, matrixView, routesView, stagesView, type AlertsResponse, type KpiValue, type MatrixResponse, type RoutesResponse, type StagesResponse } from './views';


/** Routes with fewer measured deliveries are not named "the worst route" (as the reference prototype: n ≥ 8). */
export const WORST_ROUTE_MIN_N = 8;
/** Free-time alerts shown on the page (the full list is in /api/demurrage/alerts). */
export const TOWER_ALERTS = 9;
/** Months of the 3D demurrage bars. */
export const MATRIX_MONTHS = 6;

const KPI_IDS = ['otif', 'otd', 'schedule_reliability', 'lead_time', 'dd_cost', 'containers_at_risk', 'stage_breakdown', 'channel_mix'] as const;

export type TowerData = {
  filters: TowerFilters;
  period: { from: LocalDate; to: LocalDate };
  generated_at: string;
  kpis: Record<(typeof KPI_IDS)[number] | 'clearance_time', KpiValue> & {
    volume: { teus: number; shipments: number };
    dd_cost_brl: { brl_cents: number; missing_rate: number };
  };
  worst_route: (RouteAgg & { name: string }) | null;
  routes: RoutesResponse;
  matrix: MatrixResponse;
  alerts: AlertsResponse;
  stages: StagesResponse;
  carriers: { id: string; name: string }[];
  /** Provenance of the shipments shown: "sim" → seal "exemplo". */
  source: 'sim' | 'live' | null;
};

export async function towerData(db: Db, f: TowerFilters, now: Date): Promise<TowerData> {
  const to = todayLocal(now);
  const from = addDaysLocal(to, -(f.period - 1));
  const filters: Filters & { from: LocalDate; to: LocalDate } = {
    from,
    to,
    ...(f.flow !== 'all' ? { flow: f.flow } : {}),
    ...(f.carrier ? { carrier: f.carrier } : {}),
  };
  const today = now.toISOString();
  const opts = { from, to, today };
  const importOnly = f.flow === 'export' ? null : { ...filters, flow: 'import' as const };

  const [loaded, clearance, rates, carriers, matrix, alerts] = await Promise.all([
    loadKpiInputs(db, [...KPI_IDS], { filters, comexScope: 'urf_detail' }),
    importOnly ? loadKpiInputs(db, ['clearance_time'], { filters: importOnly, comexScope: 'urf_detail' }) : null,
    fxRepo(db).between('USD', addDaysLocal(from, -10), to),
    referenceRepo(db).carriers(),
    matrixView(db, { from: firstOfMonthBack(to, MATRIX_MONTHS - 1), to, ...(f.flow !== 'all' ? { flow: f.flow } : {}) }, now),
    freeTimeView(db, { ...(f.flow !== 'all' ? { flow: f.flow } : {}), ...(f.carrier ? { carrier: f.carrier } : {}) }, { now, threshold: DEFAULT_RISK_THRESHOLD, limit: TOWER_ALERTS }),
  ]);

  const shipments = loaded.inputs.shipments ?? [];
  const values = kpiValuesFrom(loaded, KPI_IDS, opts);
  const clearanceValue: KpiValue = clearance
    ? kpiValuesFrom(clearance, ['clearance_time'], opts).clearance_time!
    : { value: null, n: 0, target: null, tone: 'ref', unit: 'days' };
  const routes = await routesView(db, shipments, { from, to }, now);
  const worst = worstRoute(routes.routes, WORST_ROUTE_MIN_N);
  const atRisk = values.containers_at_risk!;
  // No target in docs/KPIS.md: any container at risk is shown as bad, none as good (as the reference page).
  const riskTone: KpiTone = atRisk.value === null ? 'ref' : atRisk.value > 0 ? 'bad' : 'good';

  return {
    filters: f,
    period: { from, to },
    generated_at: today,
    kpis: {
      ...(values as Record<(typeof KPI_IDS)[number], KpiValue>),
      containers_at_risk: { ...atRisk, tone: riskTone },
      clearance_time: clearanceValue,
      volume: departedVolume(shipments, opts),
      dd_cost_brl: ddCostBrl(loaded.inputs.containers ?? [], opts, rates.map((r) => ({ date: r.date, sell: r.sell, currency: r.currency }))),
    },
    worst_route: worst ? { ...worst, name: routes.routes.find((r) => r.port === worst.port)!.name } : null,
    routes,
    matrix,
    alerts,
    stages: stagesView(shipments, loaded.inputs.declarations ?? [], opts),
    carriers: carriers.map((c) => ({ id: c.id, name: c.name })),
    source: dominantSource(shipments.map((s) => (s as { source?: string }).source ?? 'live')),
  };
}
