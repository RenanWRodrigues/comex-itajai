/**
 * Writes a validated CSV batch (src/domain/import) in one transaction — all lines or none — and records it in
 * ingestion_runs with source 'csv' and the user who uploaded it. Upserts by natural key, so uploading the same
 * file again changes nothing.
 */
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import type { ContainerItem, EventItem, ImportContext, ImportKind, InvoiceItem, ItemOf, ShipmentItem } from '@/domain/import/specs';
import type { Db } from './client';
import { containersRepo } from './repos/containers';
import { eventsRepo } from './repos/events';
import { invoicesRepo } from './repos/invoices';
import { shipmentsRepo } from './repos/shipments';
import { redactString } from '@/lib/log';
import { carriers, containers, ingestion_runs, ports, shipments, terminals } from './schema';

/** Sets the validation needs for its cross checks (codes and keys that already exist). */
export async function loadImportContext(db: Db): Promise<ImportContext> {
  const [p, c, t, s, k] = await Promise.all([
    db.select({ v: ports.locode }).from(ports),
    db.select({ v: carriers.id }).from(carriers),
    db.select({ v: terminals.id }).from(terminals),
    db.select({ v: shipments.booking_ref }).from(shipments),
    db.select({ v: containers.container_no }).from(containers),
  ]);
  const set = (rows: { v: string }[]) => new Set(rows.map((r) => r.v));
  return { ports: set(p), carriers: set(c), terminals: set(t), bookings: set(s), containers: set(k) };
}

async function shipmentIds(db: Db, bookings: readonly string[]): Promise<Map<string, string>> {
  if (!bookings.length) return new Map();
  const rows = await db
    .select({ id: shipments.id, booking: shipments.booking_ref })
    .from(shipments)
    .where(inArray(shipments.booking_ref, [...new Set(bookings)]));
  return new Map(rows.map((r) => [r.booking, r.id]));
}

const need = (ids: Map<string, string>, booking: string) => {
  const id = ids.get(booking);
  if (!id) throw new Error(`embarque ${booking} não encontrado`);
  return id;
};

async function write(tx: Db, kind: ImportKind, items: readonly unknown[]): Promise<number> {
  switch (kind) {
    case 'embarques':
      return (await shipmentsRepo(tx).upsert((items as ShipmentItem[]).map((s) => ({ ...s, id: randomUUID(), source: 'csv' as const })))).size;
    case 'conteineres': {
      const list = items as ContainerItem[];
      const ids = await shipmentIds(tx, list.map((c) => c.booking_ref));
      return containersRepo(tx).upsert(
        list.map(({ booking_ref, ...c }) => ({ ...c, shipment_id: need(ids, booking_ref), source: 'csv' as const })),
      );
    }
    case 'eventos': {
      const list = items as EventItem[];
      const ids = await shipmentIds(tx, list.map((e) => e.booking_ref));
      return eventsRepo(tx).upsert(
        list.map((e) => ({ shipment_id: need(ids, e.booking_ref), event: e.event, occurred_at: e.occurred_at, location: e.location, note: e.note, source: 'csv' as const })),
      );
    }
    case 'faturas':
      return invoicesRepo(tx).upsert((items as InvoiceItem[]).map((i) => ({ ...i, source: 'csv' as const })));
  }
}

export type ImportSummary = { runId: string; rows: number };

export async function importBatch<K extends ImportKind>(db: Db, kind: K, items: readonly ItemOf<K>[], actor: string): Promise<ImportSummary> {
  const [run] = await db.insert(ingestion_runs).values({ source: 'csv', actor }).returning({ id: ingestion_runs.id });
  const runId = run!.id;
  try {
    const rows = await db.transaction((tx) => write(tx as unknown as Db, kind, items));
    await db.update(ingestion_runs).set({ status: 'ok', finished_at: new Date(), rows }).where(eq(ingestion_runs.id, runId));
    return { runId, rows };
  } catch (e) {
    const err = e as Error & { cause?: Error };
    await db
      .update(ingestion_runs)
      .set({ status: 'error', finished_at: new Date(), error: redactString(err.cause?.message ?? err.message).slice(0, 500) })
      .where(eq(ingestion_runs.id, runId));
    throw e;
  }
}
