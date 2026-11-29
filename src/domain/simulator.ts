/**
 * Free-time simulator of /demurrage (pure; runs in the browser): what the D&D cost of a set of containers would be
 * if a carrier's free time were different. It changes only the free days of that carrier's containers and recomputes
 * with domain/demurrage — the same segments as the dd_cost KPI (segments ending in the period, open ones ending
 * "today"), so with the contract's free time it reproduces dd_cost exactly.
 */
import { computeContainerDD } from './demurrage';
import { billedInPeriod } from './kpis/shared';
import type { ContainerRow, Instant, LocalDate } from './types';

type Row = ContainerRow & { carrier_id?: string | null };

export type SimulatorInput = {
  /** Carrier whose free time changes (null = every container). */
  carrier: string | null;
  /** Negotiated demurrage free days (or the single free time of `combined` containers). */
  freeDays: number;
  /** Negotiated detention free days; omitted = each container keeps its own. */
  detentionDays?: number;
  /** Period (local dates) and "today"; without a period every charged segment counts. */
  from?: LocalDate;
  to?: LocalDate;
  today?: Instant;
};

export type SimulatorResult = {
  /** US$ cents with the simulated free time (other currencies are reported, not converted — as dd_cost). */
  cost_cents: number;
  /** US$ cents with each container's own free time (= dd_cost of the period × 100). */
  baseline_cents: number;
  /** baseline − simulated (positive = savings). */
  saving_cents: number;
  excess_days: number;
  baseline_excess_days: number;
  /** Containers of the carrier with a charged segment in the period. */
  containers: number;
  other_currency_segments: number;
};

function costOf(c: ContainerRow, opts: { from: LocalDate; to: LocalDate; today?: Instant } | null): { cents: number; days: number; other: number; billed: boolean } {
  const dd = computeContainerDD(c, opts?.today !== undefined ? { today: opts.today } : {});
  const segs = opts ? billedInPeriod(dd, { from: opts.from, to: opts.to }) : dd.billed.filter((s) => s.started);
  if (dd.currency !== 'USD') return { cents: 0, days: segs.reduce((a, s) => a + s.excess, 0), other: segs.length, billed: segs.length > 0 };
  return { cents: segs.reduce((a, s) => a + s.cost_cents, 0), days: segs.reduce((a, s) => a + s.excess, 0), other: 0, billed: segs.length > 0 };
}

export function simulateFreeTime(rows: readonly Row[], input: SimulatorInput): SimulatorResult {
  if (!Number.isInteger(input.freeDays) || input.freeDays < 0) throw new RangeError('Free time deve ser um número inteiro de dias ≥ 0.');
  if (input.detentionDays !== undefined && (!Number.isInteger(input.detentionDays) || input.detentionDays < 0)) throw new RangeError('Free time de detention deve ser um número inteiro de dias ≥ 0.');
  const period = input.from && input.to ? { from: input.from, to: input.to, ...(input.today !== undefined ? { today: input.today } : {}) } : null;
  const out: SimulatorResult = { cost_cents: 0, baseline_cents: 0, saving_cents: 0, excess_days: 0, baseline_excess_days: 0, containers: 0, other_currency_segments: 0 };
  for (const c of rows) {
    const base = costOf(c, period);
    out.baseline_cents += base.cents;
    out.baseline_excess_days += base.days;
    const mine = input.carrier === null || (c.carrier_id ?? null) === input.carrier;
    if (!mine) {
      out.cost_cents += base.cents;
      out.excess_days += base.days;
      out.other_currency_segments += base.other;
      continue;
    }
    const sim = costOf({ ...c, free_days_demurrage: input.freeDays, ...(input.detentionDays !== undefined ? { free_days_detention: input.detentionDays } : {}) }, period);
    out.cost_cents += sim.cents;
    out.excess_days += sim.days;
    out.other_currency_segments += sim.other;
    if (base.billed) out.containers++;
  }
  out.saving_cents = out.baseline_cents - out.cost_cents;
  return out;
}
