/**
 * Everything /demurrage shows (numbers; the UI formats): D&D KPIs (US$ and R$), the carrier × 6-month 3D bars per
 * segment kind, free-time alerts with their booking, invoices checked against the engine, and the containers +
 * contract free time the client-side simulator needs. Containers are import-only (no flow filter).
 */
import { inArray } from 'drizzle-orm';
import { DEFAULT_RISK_THRESHOLD } from '@/domain/demurrage';
import { ddCostBrl, ddMatrix, freeTimeList, type DDMatrix, type FreeTimeItem, type MatrixKind } from '@/domain/demurrageViews';
import { checkInvoice, type InvoiceCheck } from '@/domain/invoiceCheck';
import { compute as containersAtRisk } from '@/domain/kpis/containers_at_risk';
import { compute as ddCost } from '@/domain/kpis/dd_cost';
import { compute as ddCostPerTeu } from '@/domain/kpis/dd_cost_per_teu';
import { compute as ddDays } from '@/domain/kpis/dd_days';
import { compute as ddIncidence } from '@/domain/kpis/dd_incidence';
import { compute as freeTimeUsage } from '@/domain/kpis/free_time_usage';
import type { DemurrageFilters } from '@/domain/pageFilters';
import { dominantSource } from '@/domain/routes';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { firstOfMonthBack } from '@/domain/towerFilters';
import type { ContainerRow, InvoiceRow } from '@/domain/types';
import type { Db } from '../client';
import { containersRepo } from '../repos/containers';
import { fxRepo } from '../repos/fx';
import { invoicesRepo } from '../repos/invoices';
import { referenceRepo } from '../repos/reference';
import { shipments } from '../schema';

/** Alerts shown on the page (the most urgent); the CSV (/api/demurrage/alerts.csv) has every open container. */
export const ALERT_ROWS = 20;
export const BAR_MONTHS = 6;

export type AlertRow = FreeTimeItem & { booking_ref: string | null };
export type InvoiceView = InvoiceRow & InvoiceCheck & { carrier_id: string | null };
/** Container fields the simulator needs (the browser recomputes the cost with domain/demurrage). */
export type SimContainer = ContainerRow & { container_no: string; carrier_id: string | null };

export type DemurrageData = {
  filters: DemurrageFilters;
  period: { from: string; to: string };
  now: string;
  kpis: {
    dd_cost: number | null;
    dd_cost_brl: { brl_cents: number; missing_rate: number };
    other_currencies: boolean;
    dd_days: number | null;
    dd_incidence: number | null;
    dd_cost_per_teu: number | null;
    free_time_usage: number | null;
    containers_at_risk: number | null;
    open_containers: number;
  };
  /** Share of the period's US$ cost of the costliest carrier (headline). */
  top_carrier: { id: string; share: number } | null;
  /** Carrier × last 6 months, every carrier (fixed axes), per segment kind. */
  bars: Record<MatrixKind, DDMatrix>;
  alerts: AlertRow[];
  alerts_total: number;
  invoices: InvoiceView[];
  sim: { containers: SimContainer[] };
  carriers: { id: string; name: string; free_days_demurrage: number; free_days_detention: number }[];
  source: 'sim' | 'live' | null;
};

export async function demurrageData(db: Db, f: DemurrageFilters, now: Date): Promise<DemurrageData> {
  const to = todayLocal(now);
  const from = addDaysLocal(to, -(f.period - 1));
  const today = now.toISOString();
  const opts = { from, to, today };
  const byCarrier = f.carrier ? { carrier: f.carrier } : {};
  const barsFrom = firstOfMonthBack(to, BAR_MONTHS - 1);
  const repo = containersRepo(db);
  const [rows, barRows, open, invoices, carriers, rates] = await Promise.all([
    repo.forPeriod({ from, to, ...byCarrier }),
    repo.forPeriod({ from: barsFrom, to }),
    repo.open(byCarrier),
    invoicesRepo(db).list({ from, to, ...byCarrier }),
    referenceRepo(db).carriers(),
    fxRepo(db).between('USD', addDaysLocal(from, -10), to),
  ]);

  // KPIs over the same rows (dd_cost base) — open containers are part of forPeriod.
  const cost = ddCost(rows, opts);
  const risk = containersAtRisk(rows, opts);
  const total = ddMatrix(rows, opts);
  const perCarrier = new Map<string, number>();
  for (const c of total.cells) perCarrier.set(c.carrier_id, (perCarrier.get(c.carrier_id) ?? 0) + c.usd_cents);
  const sum = [...perCarrier.values()].reduce((a, b) => a + b, 0);
  const top = [...perCarrier].sort((a, b) => b[1] - a[1])[0];

  // Alerts with the shipment's booking.
  const list = freeTimeList(open, { today: now, threshold: DEFAULT_RISK_THRESHOLD });
  const ids = [...new Set(list.slice(0, ALERT_ROWS).map((a) => a.shipment_id).filter((x): x is string => !!x))];
  const bookings = ids.length ? await db.select({ id: shipments.id, booking: shipments.booking_ref }).from(shipments).where(inArray(shipments.id, ids)) : [];
  const bookingOf = new Map(bookings.map((b) => [b.id, b.booking]));

  // Invoices against the engine (their containers may have closed outside the period).
  const invContainers = new Map((await repo.byNumbers(invoices.map((i) => i.container_no))).map((c) => [c.container_no, c]));
  const barsOpts = { from: barsFrom, to, today };

  return {
    filters: f,
    period: { from, to },
    now: today,
    kpis: {
      dd_cost: cost.value,
      dd_cost_brl: ddCostBrl(rows, opts, rates.map((r) => ({ date: r.date, sell: r.sell, currency: r.currency }))),
      other_currencies: cost.detail?.has_other_currencies ?? false,
      dd_days: ddDays(rows, opts).value,
      dd_incidence: ddIncidence(rows, opts).value,
      dd_cost_per_teu: ddCostPerTeu(rows, opts).value,
      free_time_usage: freeTimeUsage(rows, opts).value,
      containers_at_risk: risk.value,
      open_containers: risk.n,
    },
    top_carrier: top && sum > 0 ? { id: top[0], share: top[1] / sum } : null,
    bars: { demurrage: ddMatrix(barRows, barsOpts, 'demurrage'), detention: ddMatrix(barRows, barsOpts, 'detention'), total: ddMatrix(barRows, barsOpts, 'total') },
    alerts: list.slice(0, ALERT_ROWS).map((a) => ({ ...a, booking_ref: a.shipment_id ? (bookingOf.get(a.shipment_id) ?? null) : null })),
    alerts_total: list.length,
    // Divergent first, then the most recent: what needs action is on top.
    invoices: invoices
      .map((i) => ({ ...i, ...checkInvoice(i, invContainers.get(i.container_no), today) }))
      .sort((a, b) => Number(b.divergent) - Number(a.divergent) || b.invoice_date.localeCompare(a.invoice_date) || a.invoice_no.localeCompare(b.invoice_no)),
    sim: {
      containers: rows.map((c) => ({
        container_no: c.container_no,
        carrier_id: c.carrier_id,
        discharged_at: c.discharged_at,
        gate_out_at: c.gate_out_at,
        empty_returned_at: c.empty_returned_at,
        free_days_demurrage: c.free_days_demurrage,
        free_days_detention: c.free_days_detention,
        free_mode: c.free_mode,
        tariff_tiers: c.tariff_tiers,
        ...(c.currency ? { currency: c.currency } : {}),
      })),
    },
    carriers: carriers.map((c) => ({ id: c.id, name: c.name, free_days_demurrage: c.free_days_demurrage, free_days_detention: c.free_days_detention })),
    source: dominantSource(rows.map((r) => r.source)),
  };
}
