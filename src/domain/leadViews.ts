/**
 * Views of the /prazos page over shipments (pure). Stage durations come from stage_breakdown / durationKpi;
 * lead time is the lead_time KPI's interval (atd → delivered_at). Weeks are local São Paulo weeks, Monday first.
 */
import { compute as stageBreakdown, STAGES, type StageId, type StageStat } from './kpis/stage_breakdown';
import { counterpart } from './routes';
import { addDaysLocal, elapsedDays, inPeriod, toTz } from './time';
import type { Instant, KpiOpts, LocalDate, ShipmentRow } from './types';

type Row = ShipmentRow & { booking_ref?: string; carrier_id?: string | null };

/** Monday of the local week of `d`. */
export function weekStart(d: LocalDate): LocalDate {
  const dow = toTz(new Date(`${d}T12:00:00-03:00`)).getDay(); // 0 = Sunday
  return addDaysLocal(d, -((dow + 6) % 7));
}

export type Week = { from: LocalDate; to: LocalDate; label: string };

/** Weeks (Monday → Sunday) that touch the period, oldest first; label "dd/MM" of the Monday. */
export function weeksOf(from: LocalDate, to: LocalDate): Week[] {
  const out: Week[] = [];
  for (let w = weekStart(from); w <= to; w = addDaysLocal(w, 7)) out.push({ from: w, to: addDaysLocal(w, 6), label: `${w.slice(8, 10)}/${w.slice(5, 7)}` });
  return out;
}

/**
 * Mean days of each stage (rows, in journey order) by the week its END falls in (columns) — the same rule as
 * stage_breakdown. null = no measured stage that week (the 3D surface draws it as 0; the table shows "—").
 */
export function stageWeekGrid(rows: readonly ShipmentRow[], weeks: readonly Week[], today?: Instant): (number | null)[][] {
  const perWeek = weeks.map((w) => stageBreakdown(rows, { from: w.from, to: w.to, ...(today ? { today } : {}) }).detail!.stages);
  return STAGES.map((s) => perWeek.map((stages) => stages.find((x) => x.id === s.id)!.mean));
}

export type GanttStageData = { id: StageId; label: string; start: Instant | null; end: Instant | null; slaDays?: number };

/** Stages of one shipment for the Gantt, with each stage's p90 of the period as its deadline. */
export function shipmentStages(r: ShipmentRow, stats: readonly StageStat[]): GanttStageData[] {
  return STAGES.map((s) => {
    const p90 = stats.find((x) => x.id === s.id)?.p90 ?? null;
    return { id: s.id, label: s.label, start: r[s.from] ?? null, end: r[s.to] ?? null, ...(p90 !== null ? { slaDays: p90 } : {}) };
  });
}

export type SlowShipment = {
  booking_ref: string;
  carrier: string | null;
  port: string;
  atd: Instant;
  delivered_at: Instant;
  lead_days: number;
  /** Stage that most exceeded its p90 (or, if none did, its mean); null when no stage was measured. */
  stage: StageId | null;
  stage_label: string | null;
  stage_days: number | null;
  /** Days above the stage's p90 (≤ 0 = within it). */
  over_p90: number | null;
  stages: GanttStageData[];
};

/** The `limit` shipments with the longest lead time (atd → delivered, delivered in the period) and the stage to blame. */
export function slowestShipments(rows: readonly Row[], opts: KpiOpts, limit = 20): SlowShipment[] {
  const stats = stageBreakdown(rows, opts).detail!.stages;
  const out: SlowShipment[] = [];
  for (const r of rows) {
    if (!r.atd || !r.delivered_at || !inPeriod(r.delivered_at, opts.from, opts.to)) continue;
    const lead = elapsedDays(r.atd, r.delivered_at);
    if (lead < 0) continue;
    const stages = shipmentStages(r, stats);
    let worst: { id: StageId; label: string; days: number; score: number; over: number | null } | null = null;
    for (const s of stages) {
      if (!s.start || !s.end) continue;
      const days = elapsedDays(s.start, s.end);
      if (days < 0) continue;
      const st = stats.find((x) => x.id === s.id)!;
      const over = st.p90 === null ? null : days - st.p90;
      // Above p90 beats everything; otherwise the largest excess over the mean.
      const score = over !== null && over > 0 ? 1e6 + over : days - (st.mean ?? 0);
      if (!worst || score > worst.score) worst = { id: s.id, label: s.label, days, score, over };
    }
    out.push({
      booking_ref: r.booking_ref ?? r.id,
      carrier: r.carrier_id ?? null,
      port: counterpart(r),
      atd: r.atd,
      delivered_at: r.delivered_at,
      lead_days: lead,
      stage: worst?.id ?? null,
      stage_label: worst?.label ?? null,
      stage_days: worst?.days ?? null,
      over_p90: worst?.over ?? null,
      stages,
    });
  }
  return out.sort((a, b) => b.lead_days - a.lead_days || a.booking_ref.localeCompare(b.booking_ref)).slice(0, limit);
}

