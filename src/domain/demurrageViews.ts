/**
 * Views of demurrage & detention for the dashboards and alerts (pure; formulas stay in demurrage.ts and the KPIs):
 * - `freeTimeList`: open containers by free days remaining (the "contêineres em risco" table and the alert job);
 * - `ddMatrix`: carrier × month cost in US$ (the 3D bars), by the month of each charged segment's end.
 */
import { computeContainerDD, tieredCost, type SegmentKind } from './demurrage';
import { toBrl, type Rate } from './fx';
import { billedInPeriod } from './kpis/shared';
import type { ContainerRow, Currency, Instant, KpiOpts, LocalDate } from './types';

type WithParties = ContainerRow & { container_no: string; carrier_id: string | null; terminal_id: string | null; shipment_id?: string | null };

export type FreeTimeItem = {
  container_no: string;
  /** Shipment of the container (the page shows its booking). */
  shipment_id: string | null;
  carrier_id: string | null;
  terminal_id: string | null;
  /** Segment that is running now: demurrage before gate-out, detention after (or the combined one). */
  segment: SegmentKind;
  /** Free days remaining (negative = already exceeded by that many days). */
  remaining: number;
  at_risk: boolean;
  /** Excess days so far and their cost, in cents of the contract currency. */
  excess: number;
  cost_cents: number;
  /** What one more day costs, in cents of the contract currency. */
  next_day_cents: number;
  currency: Currency;
};

/** Open containers with a running segment, most urgent first (ties by container number). */
export function freeTimeList(rows: readonly WithParties[], opts: { today: Instant | Date; threshold?: number }): FreeTimeItem[] {
  const out: FreeTimeItem[] = [];
  for (const c of rows) {
    const dd = computeContainerDD(c, { today: opts.today, ...(opts.threshold !== undefined ? { threshold: opts.threshold } : {}) });
    if (dd.remaining === null) continue;
    const ticking = dd.billed.find((s) => s.open)!;
    out.push({
      container_no: c.container_no,
      shipment_id: c.shipment_id ?? null,
      carrier_id: c.carrier_id,
      terminal_id: c.terminal_id,
      segment: ticking.kind,
      remaining: dd.remaining,
      at_risk: dd.atRisk,
      excess: ticking.excess,
      cost_cents: ticking.cost_cents,
      next_day_cents: tieredCost(ticking.excess + 1, c.tariff_tiers) - tieredCost(ticking.excess, c.tariff_tiers),
      currency: dd.currency,
    });
  }
  return out.sort((a, b) => a.remaining - b.remaining || a.container_no.localeCompare(b.container_no));
}

/** `usd_cents`: integer cents (CLAUDE.md rule 5); `usd`: the same in dollars, for the chart. */
export type DDMatrixCell = { carrier_id: string; ym: string; usd_cents: number; usd: number; containers: number };
export type DDMatrix = {
  /** Every month of the period, in order ("2026-09"). */
  months: string[];
  carriers: string[];
  /** Only non-empty cells. */
  cells: DDMatrixCell[];
  /** Segments in other currencies (not in the US$ totals until FX conversion, as in dd_cost). */
  other_currency_segments: number;
};

/** Months whose days intersect [from, to]. */
export function monthsOf(from: LocalDate, to: LocalDate): string[] {
  const out: string[] = [];
  let [y, m] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  const end = to.slice(0, 7);
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    if (ym > end) break;
    out.push(ym);
    m = m === 12 ? 1 : m + 1;
    if (m === 1) y++;
  }
  return out;
}

/**
 * D&D cost (US$) by carrier and month of each charged segment's end, over the segments ending in the period —
 * the same segments `dd_cost` sums (open segments end provisionally today). Unknown carrier = "—" (listed last).
 */
export type MatrixKind = 'demurrage' | 'detention' | 'total';

/**
 * `kind`: only demurrage or only detention segments; `total` (default) sums every charged segment. Containers with a
 * single combined free time cannot be split, so they count only in `total`.
 */
export function ddMatrix(rows: readonly (ContainerRow & { carrier_id: string | null })[], opts: KpiOpts, kind: MatrixKind = 'total'): DDMatrix {
  const cells = new Map<string, DDMatrixCell>();
  let other = 0;
  for (const c of rows) {
    const dd = computeContainerDD(c, {
      ...(opts.today !== undefined ? { today: opts.today } : {}),
      ...(opts.threshold !== undefined ? { threshold: opts.threshold } : {}),
    });
    for (const s of billedInPeriod(dd, opts)) {
      if (kind !== 'total' && s.kind !== kind) continue;
      if (dd.currency !== 'USD') {
        other++;
        continue;
      }
      const carrier = c.carrier_id ?? '—';
      const ym = s.end!.slice(0, 7);
      const k = `${carrier}|${ym}`;
      const cell = cells.get(k) ?? { carrier_id: carrier, ym, usd_cents: 0, usd: 0, containers: 0 };
      cell.usd_cents += s.cost_cents;
      cell.usd = cell.usd_cents / 100;
      cell.containers++;
      cells.set(k, cell);
    }
  }
  const unknownLast = (a: string, b: string) => Number(a === '—') - Number(b === '—') || a.localeCompare(b);
  const list = [...cells.values()].sort((a, b) => unknownLast(a.carrier_id, b.carrier_id) || a.ym.localeCompare(b.ym));
  return {
    months: monthsOf(opts.from, opts.to),
    carriers: [...new Set(list.map((c) => c.carrier_id))],
    cells: list,
    other_currency_segments: other,
  };
}

export type DDCostBrl = {
  /** Sum in BRL cents of the segments that could be converted. */
  brl_cents: number;
  /** Segments with cost but no PTAX on their end date (not in `brl_cents`). */
  missing_rate: number;
};

/**
 * D&D cost of the period in reais (docs/KPIS.md, dd_cost): each charged segment ending in the period converted by
 * the PTAX selling rate of its end date (the provisional end — today — for open segments). Same segments as dd_cost.
 */
export function ddCostBrl(rows: readonly ContainerRow[], opts: KpiOpts, rates: readonly Rate[]): DDCostBrl {
  let brl = 0;
  let missing = 0;
  for (const c of rows) {
    const dd = computeContainerDD(c, opts.today !== undefined ? { today: opts.today } : {});
    for (const s of billedInPeriod(dd, opts)) {
      if (!s.cost_cents) continue;
      const v = toBrl(s.cost_cents, dd.currency, s.end!, rates);
      if (v === null) missing++;
      else brl += v;
    }
  }
  return { brl_cents: brl, missing_rate: missing };
}
