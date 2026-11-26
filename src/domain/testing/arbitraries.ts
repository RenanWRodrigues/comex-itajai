/**
 * fast-check generators of coherent domain rows (test-only). Timestamps go forward in the order the business
 * expects (atd < ata < delivered; discharge < gate-out < empty return), with any of them possibly missing.
 */
import fc from 'fast-check';
import type {
  ComexRow,
  ContainerRow,
  DeclarationRow,
  KpiInput,
  PortCallRow,
  ShipmentRow,
  TariffTier,
} from '../types';

const T0 = Date.parse('2025-06-01T00:00:00-03:00');
const T1 = Date.parse('2026-12-31T23:59:59-03:00');
const HOUR = 3_600_000;

const iso = (ms: number) => new Date(ms).toISOString();
const start = fc.integer({ min: T0, max: T1 });
/** A gap of 0 to `maxDays` days, at hour resolution. */
const gap = (maxDays: number) => fc.integer({ min: 0, max: maxDays * 24 }).map((h) => h * HOUR);
const maybe = <T>(a: fc.Arbitrary<T>) => fc.option(a, { nil: null, freq: 4 });
const locode = fc.constantFrom('CNSHA', 'CNNGB', 'SGSIN', 'NLRTM', 'DEHAM', 'USNYC', 'BRITJ', 'BRNVT');

export function shipmentArb(): fc.Arbitrary<ShipmentRow> {
  return fc
    .record({
      id: fc.uuid(),
      flow: fc.constantFrom('import', 'export') as fc.Arbitrary<ShipmentRow['flow']>,
      origin_locode: locode,
      dest_locode: locode,
      vessel_voyage: maybe(fc.constantFrom('V1', 'V2', 'V3', 'V4')),
      etd: start,
      etdToAtd: gap(3),
      atdToAta: gap(60),
      etaShift: fc.integer({ min: -72, max: 72 }).map((h) => h * HOUR),
      ataToDelivered: gap(20),
      promisedShift: fc.integer({ min: -10, max: 10 }),
      qty_ordered: maybe(fc.integer({ min: 0, max: 500 })),
      shortfall: fc.integer({ min: -5, max: 20 }),
      teus: fc.integer({ min: 0, max: 12 }),
      contract_transit_days: maybe(fc.integer({ min: 5, max: 60 })),
      rolled: fc.boolean(),
      has: fc.record({ atd: fc.boolean(), ata: fc.boolean(), delivered: fc.boolean(), promised: fc.boolean(), eta: fc.boolean() }),
    })
    .map((g): ShipmentRow => {
      const atd = g.etd + g.etdToAtd;
      const ata = atd + g.atdToAta;
      const delivered = ata + g.ataToDelivered;
      const promised = new Date(delivered + g.promisedShift * 24 * HOUR).toISOString().slice(0, 10);
      return {
        id: g.id,
        flow: g.flow,
        origin_locode: g.origin_locode,
        dest_locode: g.dest_locode,
        vessel_voyage: g.vessel_voyage,
        promised_date: g.has.promised ? promised : null,
        etd: iso(g.etd),
        atd: g.has.atd ? iso(atd) : null,
        eta_initial: g.has.eta ? iso(ata + g.etaShift) : null,
        ata: g.has.ata ? iso(ata) : null,
        delivered_at: g.has.delivered ? iso(delivered) : null,
        qty_ordered: g.qty_ordered,
        qty_delivered: g.qty_ordered === null ? null : Math.max(0, g.qty_ordered - g.shortfall),
        teus: g.teus,
        contract_transit_days: g.contract_transit_days,
        rolled: g.rolled,
      };
    });
}

export function tiersArb(): fc.Arbitrary<TariffTier[]> {
  return fc
    .tuple(fc.integer({ min: 1, max: 10 }), fc.integer({ min: 0, max: 50_000 }), fc.integer({ min: 0, max: 50_000 }))
    .map(([split, a, b]) => [
      { from: 1, to: split, rate_cents: a },
      { from: split + 1, to: null, rate_cents: b },
    ]);
}

export function containerArb(): fc.Arbitrary<ContainerRow> {
  return fc
    .record({
      discharged: start,
      dwell: gap(30),
      detention: gap(30),
      steps: fc.integer({ min: 0, max: 3 }),
      free_days_demurrage: fc.integer({ min: 0, max: 21 }),
      free_days_detention: fc.integer({ min: 0, max: 21 }),
      free_mode: fc.constantFrom('separate', 'combined') as fc.Arbitrary<ContainerRow['free_mode']>,
      tariff_tiers: tiersArb(),
      type: fc.constantFrom('20DC', '40HC', '40RF') as fc.Arbitrary<NonNullable<ContainerRow['type']>>,
    })
    .map((g): ContainerRow => {
      // steps: 0 = not discharged, 1 = in the terminal, 2 = out, 3 = empty returned
      const out = g.discharged + g.dwell;
      const back = out + g.detention;
      return {
        type: g.type,
        discharged_at: g.steps >= 1 ? iso(g.discharged) : null,
        gate_out_at: g.steps >= 2 ? iso(out) : null,
        empty_returned_at: g.steps >= 3 ? iso(back) : null,
        free_days_demurrage: g.free_days_demurrage,
        free_days_detention: g.free_days_detention,
        free_mode: g.free_mode,
        tariff_tiers: g.tariff_tiers,
      };
    });
}

export function declarationArb(): fc.Arbitrary<DeclarationRow> {
  return fc
    .record({
      registered: start,
      toChannel: gap(3),
      toRelease: gap(10),
      channel: maybe(fc.constantFrom('verde', 'amarelo', 'vermelho', 'cinza') as fc.Arbitrary<NonNullable<DeclarationRow['channel']>>),
      released: fc.boolean(),
    })
    .map((g): DeclarationRow => {
      const ch = g.registered + g.toChannel;
      return {
        kind: 'DUIMP',
        registered_at: iso(g.registered),
        channel: g.channel,
        channel_at: g.channel ? iso(ch) : null,
        released_at: g.released ? iso(ch + g.toRelease) : null,
      };
    });
}

export function comexArb(): fc.Arbitrary<ComexRow> {
  return fc.record({
    year_month: fc
      .tuple(fc.integer({ min: 2024, max: 2026 }), fc.integer({ min: 1, max: 12 }))
      .map(([y, m]) => `${y}-${String(m).padStart(2, '0')}`),
    flow: fc.constantFrom('import', 'export') as fc.Arbitrary<ComexRow['flow']>,
    country_iso3: maybe(fc.constantFrom('CHN', 'USA', 'ARG', 'DEU')),
    urf: maybe(fc.constantFrom('0927800', '0817600')),
    fob_usd: fc.integer({ min: 0, max: 5_000_000 }),
    kg: fc.integer({ min: 0, max: 2_000_000 }),
    freight_usd: maybe(fc.integer({ min: 0, max: 500_000 })),
  });
}

export function portCallArb(): fc.Arbitrary<PortCallRow> {
  return fc
    .record({ arrived: start, wait: gap(5), has: fc.boolean() })
    .map((g) => ({ arrived_at: iso(g.arrived), berthed_at: g.has ? iso(g.arrived + g.wait) : null }));
}

/** Generator for the row list a KPI reads. */
export function arbitraryFor(input: KpiInput): fc.Arbitrary<unknown> {
  switch (input) {
    case 'shipments':
      return shipmentArb();
    case 'containers':
      return containerArb();
    case 'declarations':
      return declarationArb();
    case 'comex':
      return comexArb();
    case 'port_calls':
      return portCallArb();
  }
}
