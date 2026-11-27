/** Customs declarations (DUIMP / DI / DU-E). Natural key: number. */
import { and, asc, eq, getTableColumns, gte, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { DataSource, DeclarationRow } from '@/domain/types';
import type { Db } from '../client';
import { chunks, inRange, iso, periodRange, toDate, type Filters } from '../filters';
import { customs_declarations as decl, shipments } from '../schema';

export type DeclarationRecord = DeclarationRow & { number: string; shipment_id: string | null; carrier_id: string | null; source: DataSource };
export type DeclarationInput = DeclarationRow & { number: string; shipment_id: string | null; source: DataSource };

type Row = typeof decl.$inferSelect & { carrier_id: string | null };

const toRecord = (r: Row): DeclarationRecord => ({
  number: r.number,
  kind: r.kind,
  shipment_id: r.shipment_id,
  carrier_id: r.carrier_id,
  registered_at: iso(r.registered_at),
  channel: r.channel,
  channel_at: iso(r.channel_at),
  released_at: iso(r.released_at),
  source: r.source,
});

export function declarationsRepo(db: Db) {
  const select = (where: SQL[]) =>
    db
      .select({ ...getTableColumns(decl), carrier_id: shipments.carrier_id })
      .from(decl)
      .leftJoin(shipments, eq(decl.shipment_id, shipments.id))
      .where(and(...where))
      .orderBy(decl.number)
      .then((rows) => (rows as Row[]).map(toRecord));

  return {
    byShipment: (shipmentId: string) => select([eq(decl.shipment_id, shipmentId)]),

    /** Registered or released in the period (the clearance KPIs use one or the other). */
    list(f: Filters): Promise<DeclarationRecord[]> {
      const where: SQL[] = [];
      if (f.flow) where.push(eq(shipments.flow, f.flow));
      if (f.carrier) where.push(eq(shipments.carrier_id, f.carrier));
      if (f.terminal) where.push(eq(shipments.terminal_id, f.terminal));
      const r = periodRange(f);
      if (r) where.push(or(inRange(decl.registered_at, r), inRange(decl.released_at, r))!);
      return select(where);
    },

    /**
     * Declarations of a kind still worth asking the Portal about: not cleared yet, or touched since `since`
     * (prompt 10: last 72 h). Least recently updated first, at most `limit`.
     */
    async forRefresh(kind: DeclarationRow['kind'], since: Date, limit = 200): Promise<DeclarationRecord[]> {
      const rows = await db
        .select({ ...getTableColumns(decl), carrier_id: shipments.carrier_id })
        .from(decl)
        .leftJoin(shipments, eq(decl.shipment_id, shipments.id))
        .where(and(eq(decl.kind, kind), or(isNull(decl.released_at), gte(decl.updated_at, since))))
        .orderBy(asc(decl.updated_at), asc(decl.number))
        .limit(limit);
      return (rows as Row[]).map(toRecord);
    },

    async upsert(rows: readonly DeclarationInput[]): Promise<number> {
      let n = 0;
      for (const part of chunks(rows)) {
        const out = await db
          .insert(decl)
          .values(
            part.map((d) => ({
              number: d.number,
              kind: d.kind,
              shipment_id: d.shipment_id,
              registered_at: toDate(d.registered_at),
              channel: d.channel,
              channel_at: toDate(d.channel_at),
              released_at: toDate(d.released_at),
              source: d.source,
            })),
          )
          .onConflictDoUpdate({
            target: decl.number,
            set: {
              kind: sql`excluded.kind`,
              shipment_id: sql`excluded.shipment_id`,
              registered_at: sql`excluded.registered_at`,
              channel: sql`excluded.channel`,
              channel_at: sql`excluded.channel_at`,
              released_at: sql`excluded.released_at`,
              source: sql`excluded.source`,
              updated_at: sql`now()`,
            },
          })
          .returning({ n: decl.number });
        n += out.length;
      }
      return n;
    },
  };
}
