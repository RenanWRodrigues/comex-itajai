/**
 * Containers with the shipment's carrier and flow, as domain rows for the D&D KPIs.
 * - open(): discharged and empty not returned (the free-time alerts);
 * - closedInPeriod(): a segment ended in the period (gate-out or empty return);
 * - forPeriod(): both, what the D&D KPIs of a period need (open segments end "today").
 */
import { and, eq, getTableColumns, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { ContainerRow, ContainerType, DataSource } from '@/domain/types';
import type { Db } from '../client';
import { chunks, inRange, iso, periodRange, toDate, type Filters } from '../filters';
import { containers, shipments } from '../schema';

export type ContainerRecord = ContainerRow & {
  container_no: string;
  shipment_id: string | null;
  type: ContainerType;
  terminal_id: string | null;
  carrier_id: string | null;
  source: DataSource;
};

export type ContainerInput = ContainerRow & {
  container_no: string;
  shipment_id: string | null;
  type: ContainerType;
  terminal_id?: string | null;
  source: DataSource;
};

/** Filters that live on the shipment or the container (period is applied by each method). */
function commonConditions(f: Filters): SQL[] {
  const where: SQL[] = [];
  if (f.flow) where.push(eq(shipments.flow, f.flow));
  if (f.carrier) where.push(eq(shipments.carrier_id, f.carrier));
  if (f.terminal) where.push(eq(containers.terminal_id, f.terminal));
  if (f.port) where.push(or(eq(shipments.origin_locode, f.port), eq(shipments.dest_locode, f.port))!);
  if (f.route) where.push(eq(shipments.origin_locode, f.route)); // containers exist for imports: route = origin
  return where;
}

type Row = typeof containers.$inferSelect & { carrier_id: string | null };

function toRecord(r: Row): ContainerRecord {
  return {
    container_no: r.container_no,
    shipment_id: r.shipment_id,
    type: r.type,
    terminal_id: r.terminal_id,
    carrier_id: r.carrier_id,
    discharged_at: iso(r.discharged_at),
    gate_out_at: iso(r.gate_out_at),
    empty_returned_at: iso(r.empty_returned_at),
    free_days_demurrage: r.free_days_demurrage,
    free_days_detention: r.free_days_detention,
    free_mode: r.free_mode,
    tariff_tiers: r.tariff_tiers,
    currency: r.currency,
    source: r.source,
  };
}

export function containersRepo(db: Db) {
  const select = (where: SQL[]) =>
    db
      .select({ ...getTableColumns(containers), carrier_id: shipments.carrier_id })
      .from(containers)
      .leftJoin(shipments, eq(containers.shipment_id, shipments.id))
      .where(and(...where))
      .orderBy(containers.container_no)
      .then((rows) => (rows as Row[]).map(toRecord));

  const openWhere = () => [isNotNull(containers.discharged_at), isNull(containers.empty_returned_at)];
  const closedWhere = (f: Filters) => {
    const r = periodRange(f);
    if (!r) throw new Error('closedInPeriod precisa de um período (from/to).');
    return or(inRange(containers.gate_out_at, r), inRange(containers.empty_returned_at, r))!;
  };

  return {
    open: (f: Filters = {}) => select([...commonConditions(f), ...openWhere()]),
    closedInPeriod: (f: Filters) => select([...commonConditions(f), closedWhere(f)]),
    forPeriod: (f: Filters) => select([...commonConditions(f), or(and(...openWhere()), closedWhere(f))!]),
    byShipment: (shipmentId: string) => select([eq(containers.shipment_id, shipmentId)]),
    /** The given containers (e.g. those of a list of invoices); empty list → no query. */
    byNumbers: async (nos: readonly string[]) => (nos.length ? select([inArray(containers.container_no, [...new Set(nos)])]) : []),

    async upsert(rows: readonly ContainerInput[]): Promise<number> {
      let n = 0;
      for (const part of chunks(rows)) {
        const out = await db
          .insert(containers)
          .values(
            part.map((c) => ({
              container_no: c.container_no,
              shipment_id: c.shipment_id,
              type: c.type,
              terminal_id: c.terminal_id ?? null,
              discharged_at: toDate(c.discharged_at),
              gate_out_at: toDate(c.gate_out_at),
              empty_returned_at: toDate(c.empty_returned_at),
              free_days_demurrage: c.free_days_demurrage,
              free_days_detention: c.free_days_detention,
              free_mode: c.free_mode,
              tariff_tiers: c.tariff_tiers,
              currency: c.currency ?? 'USD',
              source: c.source,
            })),
          )
          .onConflictDoUpdate({
            target: containers.container_no,
            set: {
              shipment_id: sql`excluded.shipment_id`,
              type: sql`excluded.type`,
              terminal_id: sql`excluded.terminal_id`,
              discharged_at: sql`excluded.discharged_at`,
              gate_out_at: sql`excluded.gate_out_at`,
              empty_returned_at: sql`excluded.empty_returned_at`,
              free_days_demurrage: sql`excluded.free_days_demurrage`,
              free_days_detention: sql`excluded.free_days_detention`,
              free_mode: sql`excluded.free_mode`,
              tariff_tiers: sql`excluded.tariff_tiers`,
              currency: sql`excluded.currency`,
              source: sql`excluded.source`,
              updated_at: sql`now()`,
            },
          })
          .returning({ no: containers.container_no });
        n += out.length;
      }
      return n;
    },
  };
}
