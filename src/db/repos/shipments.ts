/**
 * Shipments: filtered reads (returning domain rows with the milestones that `stage_breakdown` needs) and the
 * idempotent upsert used by CSV import, jobs and the simulation (natural key: booking_ref).
 */
import { and, eq, getTableColumns, or, sql, type SQL } from 'drizzle-orm';
import type { DataSource, ShipmentRow } from '@/domain/types';
import type { Db } from '../client';
import { chunks, inRange, iso, periodRange, toDate, type Filters } from '../filters';
import { containers, customs_declarations, shipment_events, shipments } from '../schema';

export type ShipmentRecord = ShipmentRow & {
  booking_ref: string;
  carrier_id: string | null;
  terminal_id: string | null;
  source: DataSource;
};

export type ShipmentInput = ShipmentRow & { booking_ref: string; terminal_id?: string | null; source: DataSource };

/** WHERE clauses for the common filters (period: any milestone of the shipment falls in it). */
export function shipmentConditions(f: Filters): SQL[] {
  const where: SQL[] = [];
  if (f.flow) where.push(eq(shipments.flow, f.flow));
  if (f.carrier) where.push(eq(shipments.carrier_id, f.carrier));
  if (f.terminal) where.push(eq(shipments.terminal_id, f.terminal));
  if (f.port) where.push(or(eq(shipments.origin_locode, f.port), eq(shipments.dest_locode, f.port))!);
  if (f.route) {
    where.push(
      or(
        and(eq(shipments.flow, 'import'), eq(shipments.origin_locode, f.route)),
        and(eq(shipments.flow, 'export'), eq(shipments.dest_locode, f.route)),
      )!,
    );
  }
  const r = periodRange(f);
  if (r) {
    const promised = sql`(${shipments.promised_date} between ${f.from ?? '1900-01-01'} and ${f.to ?? '9999-12-31'})`;
    where.push(
      sql`(${inRange(shipments.etd, r)} or ${inRange(shipments.atd, r)} or ${inRange(shipments.ata, r)} or ${inRange(shipments.delivered_at, r)} or ${promised})`,
    );
  }
  return where;
}

/** Milestones of the shipment's containers / declaration / events (joined for stage_breakdown). */
const firstOf = (q: SQL) => sql<Date | string | null>`${q}`;
const milestones = {
  berthed_at: firstOf(
    sql`(select min(${shipment_events.occurred_at}) from ${shipment_events} where ${shipment_events.shipment_id} = ${shipments.id} and ${shipment_events.event} = 'berthed')`,
  ),
  discharged_at: firstOf(sql`(select min(${containers.discharged_at}) from ${containers} where ${containers.shipment_id} = ${shipments.id})`),
  gate_out_at: firstOf(sql`(select min(${containers.gate_out_at}) from ${containers} where ${containers.shipment_id} = ${shipments.id})`),
  registered_at: firstOf(
    sql`(select min(${customs_declarations.registered_at}) from ${customs_declarations} where ${customs_declarations.shipment_id} = ${shipments.id})`,
  ),
  channel_at: firstOf(
    sql`(select min(${customs_declarations.channel_at}) from ${customs_declarations} where ${customs_declarations.shipment_id} = ${shipments.id})`,
  ),
  released_at: firstOf(
    sql`(select max(${customs_declarations.released_at}) from ${customs_declarations} where ${customs_declarations.shipment_id} = ${shipments.id})`,
  ),
};

type Row = typeof shipments.$inferSelect & { [K in keyof typeof milestones]: Date | string | null };

function toRecord(r: Row): ShipmentRecord {
  return {
    id: r.id,
    booking_ref: r.booking_ref,
    flow: r.flow,
    carrier_id: r.carrier_id,
    terminal_id: r.terminal_id,
    origin_locode: r.origin_locode,
    dest_locode: r.dest_locode,
    vessel_voyage: r.vessel_voyage,
    promised_date: r.promised_date,
    etd: iso(r.etd),
    atd: iso(r.atd),
    eta_initial: iso(r.eta_initial),
    ata: iso(r.ata),
    delivered_at: iso(r.delivered_at),
    qty_ordered: r.qty_ordered,
    qty_delivered: r.qty_delivered,
    teus: r.teus,
    contract_transit_days: r.contract_transit_days,
    rolled: r.rolled,
    source: r.source,
    berthed_at: iso(r.berthed_at),
    discharged_at: iso(r.discharged_at),
    registered_at: iso(r.registered_at),
    channel_at: iso(r.channel_at),
    released_at: iso(r.released_at),
    gate_out_at: iso(r.gate_out_at),
  };
}

export function shipmentsRepo(db: Db) {
  return {
    async list(f: Filters): Promise<ShipmentRecord[]> {
      const rows = await db
        .select({ ...getTableColumns(shipments), ...milestones })
        .from(shipments)
        .where(and(...shipmentConditions(f)))
        .orderBy(shipments.booking_ref);
      return (rows as unknown as Row[]).map(toRecord);
    },

    async byBooking(bookingRef: string): Promise<ShipmentRecord | null> {
      const rows = await db
        .select({ ...getTableColumns(shipments), ...milestones })
        .from(shipments)
        .where(eq(shipments.booking_ref, bookingRef));
      const r = rows[0] as unknown as Row | undefined;
      return r ? toRecord(r) : null;
    },

    /** Insert or update by booking_ref. Returns the id of each booking. */
    async upsert(rows: readonly ShipmentInput[]): Promise<Map<string, string>> {
      const ids = new Map<string, string>();
      for (const part of chunks(rows)) {
        const values = part.map((s) => ({
          ...(s.id ? { id: s.id } : {}),
          booking_ref: s.booking_ref,
          flow: s.flow,
          carrier_id: s.carrier_id ?? null,
          terminal_id: s.terminal_id ?? null,
          origin_locode: s.origin_locode,
          dest_locode: s.dest_locode,
          vessel_voyage: s.vessel_voyage ?? null,
          promised_date: s.promised_date,
          etd: toDate(s.etd),
          atd: toDate(s.atd),
          eta_initial: toDate(s.eta_initial),
          ata: toDate(s.ata),
          delivered_at: toDate(s.delivered_at),
          qty_ordered: s.qty_ordered,
          qty_delivered: s.qty_delivered,
          teus: s.teus,
          contract_transit_days: s.contract_transit_days,
          rolled: s.rolled,
          source: s.source,
        }));
        const out = await db
          .insert(shipments)
          .values(values)
          .onConflictDoUpdate({
            target: shipments.booking_ref,
            set: {
              flow: sql`excluded.flow`,
              carrier_id: sql`excluded.carrier_id`,
              terminal_id: sql`excluded.terminal_id`,
              origin_locode: sql`excluded.origin_locode`,
              dest_locode: sql`excluded.dest_locode`,
              vessel_voyage: sql`excluded.vessel_voyage`,
              promised_date: sql`excluded.promised_date`,
              etd: sql`excluded.etd`,
              atd: sql`excluded.atd`,
              eta_initial: sql`excluded.eta_initial`,
              ata: sql`excluded.ata`,
              delivered_at: sql`excluded.delivered_at`,
              qty_ordered: sql`excluded.qty_ordered`,
              qty_delivered: sql`excluded.qty_delivered`,
              teus: sql`excluded.teus`,
              contract_transit_days: sql`excluded.contract_transit_days`,
              rolled: sql`excluded.rolled`,
              source: sql`excluded.source`,
              updated_at: sql`now()`,
            },
          })
          .returning({ id: shipments.id, booking_ref: shipments.booking_ref });
        for (const r of out) ids.set(r.booking_ref, r.id);
      }
      return ids;
    },
  };
}
