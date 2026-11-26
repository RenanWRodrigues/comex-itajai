/** Demurrage / detention invoices (amounts in integer cents). Natural key: invoice_no. */
import { and, between, eq, getTableColumns, sql, type SQL } from 'drizzle-orm';
import type { DataSource, InvoiceRow, InvoiceStatus } from '@/domain/types';
import type { Db } from '../client';
import { chunks, type Filters } from '../filters';
import { containers, demurrage_invoices as inv, shipments } from '../schema';

export type InvoiceRecord = InvoiceRow & { carrier_id: string | null; source: DataSource };
export type InvoiceInput = InvoiceRow & { source: DataSource };
export type InvoiceFilters = Filters & { status?: InvoiceStatus };

export function invoicesRepo(db: Db) {
  return {
    /** By invoice date in the period. */
    async list(f: InvoiceFilters = {}): Promise<InvoiceRecord[]> {
      const where: SQL[] = [];
      if (f.status) where.push(eq(inv.status, f.status));
      if (f.carrier) where.push(eq(shipments.carrier_id, f.carrier));
      if (f.terminal) where.push(eq(containers.terminal_id, f.terminal));
      if (f.from || f.to) where.push(between(inv.invoice_date, f.from ?? '1900-01-01', f.to ?? '9999-12-31'));
      const rows = await db
        .select({ ...getTableColumns(inv), carrier_id: shipments.carrier_id })
        .from(inv)
        .innerJoin(containers, eq(inv.container_no, containers.container_no))
        .leftJoin(shipments, eq(containers.shipment_id, shipments.id))
        .where(and(...where))
        .orderBy(inv.invoice_date, inv.invoice_no);
      return rows.map((r) => ({
        invoice_no: r.invoice_no,
        container_no: r.container_no,
        kind: r.kind,
        days: r.days,
        amount_cents: r.amount_cents,
        currency: r.currency,
        invoice_date: r.invoice_date,
        status: r.status,
        carrier_id: r.carrier_id,
        source: r.source,
      }));
    },

    async upsert(rows: readonly InvoiceInput[]): Promise<number> {
      let n = 0;
      for (const part of chunks(rows)) {
        const out = await db
          .insert(inv)
          .values(part.map((i) => ({ ...i })))
          .onConflictDoUpdate({
            target: inv.invoice_no,
            set: {
              container_no: sql`excluded.container_no`,
              kind: sql`excluded.kind`,
              days: sql`excluded.days`,
              amount_cents: sql`excluded.amount_cents`,
              currency: sql`excluded.currency`,
              invoice_date: sql`excluded.invoice_date`,
              status: sql`excluded.status`,
              source: sql`excluded.source`,
            },
          })
          .returning({ id: inv.id });
        n += out.length;
      }
      return n;
    },
  };
}
