/**
 * Deterministic simulated data (CLAUDE.md rule 6: shown with the "exemplo" badge, generic carriers/terminals,
 * real ports and routes). Reproduces the distributions of the prototype (design-reference/comex-itajai-3d.html,
 * "dados simulados"), but as real timelines: every shipment gets timestamps in business order
 * (etd → atd → ata → berthed → discharged → registered → channel → released → gate-out → delivered → empty return)
 * and anything later than "today" is left empty — that is how in-transit shipments and open containers appear.
 * KPIs are then computed by src/domain from these rows, never stored.
 *
 * Containers and D&D exist for imports only (as in the prototype: free-time alerts are an import concern).
 */
import { computeContainerDD, teuOf, tieredCost } from '@/domain/demurrage';
import { containerNumber } from '@/domain/iso6346';
import { localDate, startOfLocalDay } from '@/domain/time';
import type {
  Channel,
  ContainerRow,
  ContainerType,
  DeclarationRow,
  InvoiceRow,
  LocalDate,
  ShipmentRow,
} from '@/domain/types';
import { CARRIERS, containerTiers } from './carriers';
import { routeByPort } from './routes';
import { createRng, deriveSeed } from './rng';
import { TERMINALS } from './terminals';

export const SIM_SEED = 20261124;
export const SIM_SHIPMENTS = 1100;

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Import origins and export destinations with the prototype weights (IMPW / EXPW). */
const IMPORT_FROM: [string, number][] = [
  ['CNSHA', 30], ['CNNGB', 22], ['KRPUS', 9], ['SGSIN', 7], ['NLRTM', 6], ['DEHAM', 6],
  ['BEANR', 5], ['USHOU', 6], ['USSAV', 3], ['MXZLO', 2], ['ARBUE', 4],
];
const EXPORT_TO: [string, number][] = [
  ['NLRTM', 14], ['DEHAM', 9], ['BEANR', 10], ['CNSHA', 10], ['CNNGB', 5], ['USSAV', 10],
  ['USHOU', 8], ['COCTG', 9], ['MXZLO', 7], ['ZADUR', 7], ['ARBUE', 8], ['SGSIN', 3],
];
const CHANNELS: Channel[] = ['verde', 'amarelo', 'vermelho', 'cinza'];
/** ~85/8/6/1 in imports (prompt 05); exports clear faster. */
const IMPORT_CHANNEL: [number, number][] = [[0, 85], [1, 8], [2, 6], [3, 1]];
const EXPORT_CHANNEL: [number, number][] = [[0, 93], [1, 4], [2, 3], [3, 0.3]];
const TEUS: [number, number][] = [[1, 30], [2, 45], [4, 15], [6, 7], [10, 3]];

export type SimShipment = ShipmentRow & { booking_ref: string; carrier_id: string; terminal_id: string; source: 'sim' };
export type SimContainer = ContainerRow & {
  container_no: string;
  shipment_id: string;
  type: ContainerType;
  terminal_id: string;
  carrier_id: string;
  source: 'sim';
};
export type SimDeclaration = DeclarationRow & { number: string; shipment_id: string; source: 'sim' };
export type SimEvent = { shipment_id: string; event: string; occurred_at: string; location: string | null; source: 'sim' };
export type SimInvoice = InvoiceRow & { source: 'sim' };

export type Simulation = {
  shipments: SimShipment[];
  containers: SimContainer[];
  declarations: SimDeclaration[];
  events: SimEvent[];
  invoices: SimInvoice[];
};

export type SimulateOpts = { seed?: number; today: LocalDate; count?: number };

export function simulate({ seed = SIM_SEED, today, count = SIM_SHIPMENTS }: SimulateOpts): Simulation {
  const now = startOfLocalDay(today).getTime() + 12 * HOUR; // noon of "today" in São Paulo
  /** ISO instant, or null when it is still in the future. */
  const at = (ms: number) => (ms <= now ? new Date(Math.round(ms / 60_000) * 60_000).toISOString() : null);

  const out: Simulation = { shipments: [], containers: [], declarations: [], events: [], invoices: [] };
  let serial = 100_000;
  let invoiceNo = 0;

  for (let i = 0; i < count; i++) {
    // Each shipment has its own generator (seed derived from the run seed and its index): tuning one
    // shipment's draws never shifts the random numbers of the others.
    const sr = createRng(deriveSeed(seed, i));
    const flow = sr.next() < 0.58 ? 'import' : 'export';
    const port = sr.pick(flow === 'import' ? IMPORT_FROM : EXPORT_TO);
    const carrier = sr.pick(CARRIERS.map((c) => [c, c.weight] as const));
    const terminal = sr.next() < TERMINALS[0]!.share ? TERMINALS[0]! : TERMINALS[1]!;
    const route = routeByPort(port)!;
    const t = route.contract_transit_days;

    // Same draws as the prototype, in days.
    const delay = sr.next() < carrier.reliability ? Math.max(0, Math.round((sr.next() - 0.6) * 3)) : Math.round(2 + sr.next() * 9);
    const wait = 0.4 + sr.next() * (sr.next() < 0.2 ? 5 : 2);
    const discharge = 0.5 + sr.next() * 1.5;
    const channelIdx = sr.pick(flow === 'import' ? IMPORT_CHANNEL : EXPORT_CHANNEL);
    const register = 0.3 + sr.next() * 1.7;
    const u = sr.next();
    const release = [0.2 + u * 0.5, 1.5 + u * 2.5, 3.5 + u * 5, 12 + u * 10][channelIdx]!;
    const pickup = 0.5 + sr.next() * 3 + (sr.next() < 0.2 ? sr.next() * 7 : 0);
    const lastMile = 0.5 + sr.next() * 1.5;
    const emptyBack = 1 + sr.next() * 4 + (sr.next() < 0.1 ? sr.next() * 8 : 0);
    const teus = sr.pick(TEUS);
    const inFull = sr.next() < 0.965;
    const qty = sr.int(20, 500);
    const rolled = sr.next() < 0.04;
    const etd = now - sr.next() * 210 * DAY;
    const atd = etd + sr.next() * 18 * HOUR;
    // Hours of noise mostly early, so a 1-day delay stays within the 24 h tolerance as in the prototype.
    const ata = atd + (t + delay) * DAY + (sr.next() - 0.7) * 10 * HOUR;
    const berthed = ata + wait * DAY;
    const discharged = berthed + discharge * DAY;
    const channelLag = Math.min(release * 0.5, (0.05 + sr.next() * 0.25)) * DAY;

    // The last 12 hex digits carry the index: unique by construction.
    const id = `${sr.uuid().slice(0, 24)}${i.toString(16).padStart(12, '0')}`;
    const home = terminal.port_locode;
    // Export: the DU-E is registered and released before departure.
    const registered = flow === 'import' ? discharged + register * DAY : atd - (release + 0.5 + sr.next() * 2) * DAY;
    const released = registered + release * DAY;
    // Export: destination customs (not in our data) still take register + release, as in the prototype's lead time.
    const gateOut = flow === 'import' ? released + pickup * DAY : discharged + (register + release + pickup) * DAY;
    const delivered = gateOut + lastMile * DAY;

    const shipment: SimShipment = {
      id,
      booking_ref: `SIM-${String(i + 1).padStart(5, '0')}`,
      flow,
      carrier_id: carrier.id,
      terminal_id: terminal.id,
      origin_locode: flow === 'import' ? port : home,
      dest_locode: flow === 'import' ? home : port,
      promised_date: localDate(new Date(atd + (t + 12) * DAY)),
      etd: at(etd),
      atd: at(atd),
      eta_initial: new Date(Math.round((atd + t * DAY) / 60_000) * 60_000).toISOString(),
      ata: at(ata),
      delivered_at: at(delivered),
      qty_ordered: qty,
      qty_delivered: at(delivered) ? (inFull ? qty : qty - sr.int(1, Math.max(1, Math.round(qty * 0.08)))) : null,
      teus,
      contract_transit_days: t,
      rolled,
      source: 'sim',
    };
    out.shipments.push(shipment);

    const berthEvent = at(berthed);
    if (berthEvent) out.events.push({ shipment_id: id, event: 'berthed', occurred_at: berthEvent, location: flow === 'import' ? home : port, source: 'sim' });
    if (shipment.delivered_at) out.events.push({ shipment_id: id, event: 'delivered', occurred_at: shipment.delivered_at, location: null, source: 'sim' });

    const regAt = at(registered);
    if (regAt) {
      const chAt = at(registered + channelLag);
      out.declarations.push({
        number: `SIM-${flow === 'import' ? 'DUIMP' : 'DUE'}-${String(i + 1).padStart(6, '0')}`,
        kind: flow === 'import' ? 'DUIMP' : 'DUE',
        shipment_id: id,
        registered_at: regAt,
        channel: chAt ? CHANNELS[channelIdx]! : null,
        channel_at: chAt,
        released_at: at(released),
        source: 'sim',
      });
    }

    if (flow !== 'import') continue;
    const types: ContainerType[] = teus === 1 ? ['20DC'] : Array.from({ length: teus / 2 }, () => (sr.next() < 0.06 ? '40RF' : '40HC'));
    types.forEach((type, k) => {
      const stagger = k * (1 + sr.next() * 3) * HOUR;
      const c: SimContainer = {
        container_no: containerNumber('YLM', 'U', serial++),
        shipment_id: id,
        type,
        terminal_id: terminal.id,
        carrier_id: carrier.id,
        discharged_at: at(discharged + stagger),
        gate_out_at: at(gateOut + stagger),
        empty_returned_at: at(delivered + emptyBack * DAY + stagger),
        free_days_demurrage: carrier.free_days_demurrage,
        free_days_detention: carrier.free_days_detention,
        free_mode: 'separate',
        tariff_tiers: containerTiers(carrier.tariff_tiers_per_teu, teuOf(type)),
        currency: 'USD',
        source: 'sim',
      };
      // A later event can't exist without the earlier one (the timeline is cut at "today" in order).
      if (!c.discharged_at) c.gate_out_at = null;
      if (!c.gate_out_at) c.empty_returned_at = null;
      out.containers.push(c);

      // Invoices for closed segments with excess, 2 days after the end; ~10% bill 2 or 3 days more than calculated —
      // above the 1-day tolerance of the divergence check (domain/invoiceCheck.ts), so they show up as divergent.
      // The extra days come from the invoice number, not from a new random draw: the generator's sequence (and
      // every other simulated value) stays the same.
      const dd = computeContainerDD(c, { today: new Date(now) });
      for (const seg of dd.billed) {
        if (seg.open || !seg.started || seg.excess === 0 || !seg.end) continue;
        const invoiceDate = startOfLocalDay(seg.end).getTime() + 2 * DAY;
        if (invoiceDate > now) continue;
        const divergent = sr.next() < 0.1;
        const days = seg.excess + (divergent ? 2 + ((invoiceNo + 1) % 2) : 0);
        const ageDays = (now - invoiceDate) / DAY;
        out.invoices.push({
          invoice_no: `SIM-INV-${String(++invoiceNo).padStart(6, '0')}`,
          container_no: c.container_no,
          kind: seg.kind === 'detention' ? 'detention' : 'demurrage',
          days,
          amount_cents: tieredCost(days, c.tariff_tiers),
          currency: 'USD',
          invoice_date: localDate(new Date(invoiceDate)),
          status: divergent && sr.next() < 0.5 ? 'contestada' : ageDays > 45 ? 'paga' : 'aberta',
          source: 'sim',
        });
      }
    });
  }
  return out;
}
