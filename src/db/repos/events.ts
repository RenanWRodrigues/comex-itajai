/** Shipment events (berthed, declaration_registered, delivered…). Natural key: shipment + event + instant. */
import { asc, eq, sql } from 'drizzle-orm';
import type { DataSource } from '@/domain/types';
import type { Db } from '../client';
import { chunks, iso, toDate } from '../filters';
import { shipment_events } from '../schema';

export type EventInput = { shipment_id: string; event: string; occurred_at: string; location?: string | null; note?: string | null; source: DataSource };
export type EventRecord = { shipment_id: string; event: string; occurred_at: string; location: string | null; note: string | null; source: DataSource };

export function eventsRepo(db: Db) {
  return {
    async byShipment(shipmentId: string): Promise<EventRecord[]> {
      const rows = await db
        .select()
        .from(shipment_events)
        .where(eq(shipment_events.shipment_id, shipmentId))
        .orderBy(asc(shipment_events.occurred_at));
      return rows.map((r) => ({ shipment_id: r.shipment_id, event: r.event, occurred_at: iso(r.occurred_at)!, location: r.location, note: r.note, source: r.source }));
    },

    async upsert(rows: readonly EventInput[]): Promise<number> {
      let n = 0;
      for (const part of chunks(rows)) {
        const out = await db
          .insert(shipment_events)
          .values(part.map((e) => ({ ...e, occurred_at: toDate(e.occurred_at)!, location: e.location ?? null, note: e.note ?? null })))
          .onConflictDoUpdate({
            target: [shipment_events.shipment_id, shipment_events.event, shipment_events.occurred_at],
            set: { location: sql`excluded.location`, note: sql`excluded.note`, source: sql`excluded.source` },
          })
          .returning({ id: shipment_events.id });
        n += out.length;
      }
      return n;
    },
  };
}
