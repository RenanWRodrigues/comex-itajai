/** Test-only row builders: sensible defaults, override what the test is about. */
import type { ComexRow, ContainerRow, DeclarationRow, PortCallRow, ShipmentRow } from '../types';

let seq = 0;

export function ship(o: Partial<ShipmentRow> = {}): ShipmentRow {
  seq++;
  return {
    id: `S${seq}`,
    flow: 'import',
    origin_locode: 'CNSHA',
    dest_locode: 'BRITJ',
    promised_date: null,
    etd: null,
    atd: null,
    eta_initial: null,
    ata: null,
    delivered_at: null,
    qty_ordered: null,
    qty_delivered: null,
    teus: 1,
    contract_transit_days: null,
    rolled: false,
    ...o,
  };
}

export const ONE_TIER = [{ from: 1, to: null, rate_cents: 10_000 }];

export function container(o: Partial<ContainerRow> = {}): ContainerRow {
  return {
    discharged_at: null,
    gate_out_at: null,
    empty_returned_at: null,
    free_days_demurrage: 7,
    free_days_detention: 7,
    free_mode: 'separate',
    tariff_tiers: ONE_TIER,
    ...o,
  };
}

export function decl(o: Partial<DeclarationRow> = {}): DeclarationRow {
  return { kind: 'DUIMP', registered_at: null, channel: null, channel_at: null, released_at: null, ...o };
}

export function comex(o: Partial<ComexRow> = {}): ComexRow {
  return { year_month: '2026-11', flow: 'import', fob_usd: 0, kg: 0, ...o };
}

export function call(o: Partial<PortCallRow> = {}): PortCallRow {
  return { arrived_at: null, berthed_at: null, ...o };
}

/** A typical period used across the tests. */
export const NOV = { from: '2026-11-01', to: '2026-11-30' } as const;
