/**
 * Rows the requested KPIs need, already filtered by the database (CLAUDE.md data flow: db/queries → domain/kpis).
 * Only the lists the KPIs name in `meta.input` are read. Comex Stat rows come from ONE scope (docs/KPIS.md):
 * the chosen scope for FOB, variation, price, freight, HHI and split (from one year earlier, for the comparisons),
 * and `br_urf` for `share_itajai`, with Itajaí's URF code from ref_codes (never hard-coded).
 */
import { getKpi, type KpiId } from '@/domain/kpis/registry';
import { shiftYears } from '@/domain/time';
import type { ComexRow, ComexScope, KpiInput, KpiInputs, LocalDate } from '@/domain/types';
import type { Db } from '../client';
import type { Filters } from '../filters';
import { comexRepo } from '../repos/comex';
import { containersRepo } from '../repos/containers';
import { declarationsRepo } from '../repos/declarations';
import { portCallsRepo } from '../repos/portCalls';
import { refCodesRepo } from '../repos/refCodes';
import { shipmentsRepo } from '../repos/shipments';

export type KpiQuery = { filters: Filters & { from: LocalDate; to: LocalDate }; comexScope: ComexScope };

export type LoadedInputs = {
  /** Inputs of every KPI except share_itajai. */
  inputs: KpiInputs;
  /** Brazil by URF (share_itajai only). */
  shareRows: readonly ComexRow[];
  /** Comex Stat code of the Itajaí URF, when the ingestion discovered it. */
  urf: string | undefined;
};

export async function loadKpiInputs(db: Db, ids: readonly KpiId[], q: KpiQuery): Promise<LoadedInputs> {
  const f = q.filters;
  const needs = new Set<KpiInput>(ids.filter((id) => id !== 'share_itajai').map((id) => getKpi(id).meta.input));
  const share = ids.includes('share_itajai');
  const comexBase = { ...(f.flow ? { flow: f.flow } : {}), from: shiftYears(f.from, -1), to: f.to };
  const [shipments, containers, declarations, portCalls, comex, shareRows, urf] = await Promise.all([
    needs.has('shipments') ? shipmentsRepo(db).list(f) : undefined,
    needs.has('containers') ? containersRepo(db).forPeriod(f) : undefined,
    needs.has('declarations') ? declarationsRepo(db).list(f) : undefined,
    needs.has('port_calls')
      ? portCallsRepo(db).list({ from: f.from, to: f.to, ...(f.port ? { port: f.port } : {}), ...(f.terminal ? { terminal: f.terminal } : {}) })
      : undefined,
    needs.has('comex') ? comexRepo(db).rows({ scope: q.comexScope, ...comexBase }) : undefined,
    share ? comexRepo(db).rows({ scope: 'br_urf', ...(f.flow ? { flow: f.flow } : {}), from: f.from, to: f.to }) : [],
    share ? refCodesRepo(db, 'comexstat').get('urf', 'itajai') : null,
  ]);
  const inputs: KpiInputs = {};
  if (shipments) inputs.shipments = shipments;
  if (containers) inputs.containers = containers;
  if (declarations) inputs.declarations = declarations;
  if (portCalls) inputs.port_calls = portCalls;
  if (comex) inputs.comex = comex;
  return { inputs, shareRows, urf: urf?.code };
}
