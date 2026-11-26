/**
 * Demurrage & detention engine (docs/KPIS.md "Demurrage e detention"). Every count of days in the project goes
 * through here: never re-implement it elsewhere (skill kpi-comex-maritimo).
 *
 * - Days used = (local end date − local start date) + 1: the first day counts as day 1, calendar days in São Paulo.
 * - Demurrage: discharge → gate-out. Detention: gate-out → empty return. Combined: discharge → empty return.
 * - Open segment (no end yet): today's local date is the provisional end.
 * - Excess = max(0, used − free). Cost = Σ over excess days k = 1…n of the rate of the band containing k.
 */
import { daysBetweenLocal, localDate } from './time';
import type { ContainerRow, Currency, FreeMode, Instant, LocalDate, TariffTier } from './types';

export const DEFAULT_RISK_THRESHOLD = 3;

/** Calendar days used from start to end, both inclusive (same local day = 1). Never negative. */
export function daysUsed(start: Instant | LocalDate, end: Instant | LocalDate): number {
  return Math.max(0, daysBetweenLocal(start, end) + 1);
}

export function excessDays(used: number, free: number): number {
  return Math.max(0, used - free);
}

export function freeDaysRemaining(free: number, used: number): number {
  return free - used;
}

/** At risk: remaining free days ≤ threshold, including negative values (already exceeded). */
export function atRisk(remaining: number, threshold = DEFAULT_RISK_THRESHOLD): boolean {
  return remaining <= threshold;
}

/**
 * Throws when the bands don't cover 1, 2, 3… without gaps or overlaps. A last band with `to` set is extended at
 * its rate (a contract never makes late days free). `schemas.ts` enforces the same rules on input.
 */
export function assertTiers(tiers: readonly TariffTier[]): void {
  if (tiers.length === 0) throw new RangeError('Tarifa sem faixas');
  let next = 1;
  tiers.forEach((t, i) => {
    if (t.from !== next) throw new RangeError(`Faixa ${i + 1} deveria começar no dia ${next}`);
    if (t.rate_cents < 0) throw new RangeError(`Faixa ${i + 1} com tarifa negativa`);
    if (t.to === null) {
      if (i !== tiers.length - 1) throw new RangeError('Só a última faixa pode ser aberta');
      return;
    }
    if (t.to < t.from) throw new RangeError(`Faixa ${i + 1} termina antes de começar`);
    next = t.to + 1;
  });
}

/** Cost in cents of `excess` excess days under the bands. */
export function tieredCost(excess: number, tiers: readonly TariffTier[]): number {
  if (excess <= 0) return 0;
  assertTiers(tiers);
  let cost = 0;
  tiers.forEach((t, i) => {
    const last = i === tiers.length - 1;
    const hi = Math.min(excess, last || t.to === null ? Infinity : t.to);
    if (hi >= t.from) cost += (hi - t.from + 1) * t.rate_cents;
  });
  return cost;
}

export type SegmentKind = 'demurrage' | 'detention' | 'combined';

export type DDSegment = {
  kind: SegmentKind;
  /** The start event happened (e.g. demurrage needs a discharge). */
  started: boolean;
  /** Started but no end event yet: counted up to today. */
  open: boolean;
  start: LocalDate | null;
  /** Actual end, or today when open. Reference date of the period (docs/KPIS.md: "fim do período de uso"). */
  end: LocalDate | null;
  free: number;
  used: number;
  excess: number;
  remaining: number;
  cost_cents: number;
};

export type ContainerDD = {
  mode: FreeMode;
  currency: Currency;
  demurrage: DDSegment;
  detention: DDSegment;
  /** Only in combined mode. */
  combined: DDSegment | null;
  /** The segments that are charged: separate → demurrage + detention; combined → the combined one. */
  billed: DDSegment[];
  excess: number;
  cost_cents: number;
  /** Discharged and the empty container not yet returned. */
  open: boolean;
  /** Free days left on the segment that is ticking now (null when nothing is ticking). */
  remaining: number | null;
  atRisk: boolean;
};

export type DDOpts = { today?: Instant | Date; threshold?: number };

function segment(
  kind: SegmentKind,
  start: Instant | null,
  end: Instant | null,
  free: number,
  tiers: readonly TariffTier[],
  today: LocalDate,
): DDSegment {
  if (start === null) {
    return { kind, started: false, open: false, start: null, end: null, free, used: 0, excess: 0, remaining: free, cost_cents: 0 };
  }
  const endDate = end === null ? today : localDate(end);
  const used = daysUsed(start, endDate);
  const excess = excessDays(used, free);
  return {
    kind,
    started: true,
    open: end === null,
    start: localDate(start),
    end: endDate,
    free,
    used,
    excess,
    remaining: freeDaysRemaining(free, used),
    cost_cents: tieredCost(excess, tiers),
  };
}

export function computeContainerDD(c: ContainerRow, opts: DDOpts = {}): ContainerDD {
  const today = localDate(opts.today ?? new Date());
  const threshold = opts.threshold ?? DEFAULT_RISK_THRESHOLD;
  const tiers = c.tariff_tiers;
  const demurrage = segment('demurrage', c.discharged_at, c.gate_out_at, c.free_days_demurrage, tiers, today);
  const detention = segment('detention', c.gate_out_at, c.empty_returned_at, c.free_days_detention, tiers, today);
  const combined =
    c.free_mode === 'combined'
      ? segment('combined', c.discharged_at, c.empty_returned_at, c.free_days_demurrage, tiers, today)
      : null;
  const billed = combined ? [combined] : [demurrage, detention];
  const ticking = combined ? (combined.open ? combined : null) : ([demurrage, detention].find((s) => s.open) ?? null);
  const remaining = ticking ? ticking.remaining : null;
  return {
    mode: c.free_mode,
    currency: c.currency ?? 'USD',
    demurrage,
    detention,
    combined,
    billed,
    excess: billed.reduce((a, s) => a + s.excess, 0),
    cost_cents: billed.reduce((a, s) => a + s.cost_cents, 0),
    open: c.discharged_at !== null && c.empty_returned_at === null,
    remaining,
    atRisk: remaining !== null && atRisk(remaining, threshold),
  };
}

/** TEU equivalent of an ISO container type (20' = 1, 40'/45' = 2); unknown type counts as 1. */
export function teuOf(type: ContainerRow['type']): number {
  return type && /^4/.test(type) ? 2 : 1;
}
