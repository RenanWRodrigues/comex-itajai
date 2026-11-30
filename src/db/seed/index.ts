/**
 * Loads the fixed reference data and the deterministic simulation into a database. Idempotent: every write is
 * an upsert by natural key, so running it twice leaves the same rows. Records the run in ingestion_runs.
 */
import { eq } from 'drizzle-orm';
import type { LocalDate } from '@/domain/types';
import type { Db } from '../client';
import { containersRepo } from '../repos/containers';
import { declarationsRepo } from '../repos/declarations';
import { eventsRepo } from '../repos/events';
import { invoicesRepo } from '../repos/invoices';
import { referenceRepo } from '../repos/reference';
import { shipmentsRepo } from '../repos/shipments';
import { ingestion_runs } from '../schema';
import { CARRIERS } from './carriers';
import { PORTS } from './ports';
import { ROUTES } from './routes';
import { simulate, SIM_SEED, type Simulation } from './simulate';
import { TERMINALS } from './terminals';

/**
 * Real reference data only — ports and routes (with waypoints), which may be real (CLAUDE.md rule 6). Used by
 * `pnpm bootstrap:prod`; carriers and terminals of the seed are generic simulation entities and stay out of it.
 */
export async function seedPortsAndRoutes(db: Db): Promise<void> {
  const ref = referenceRepo(db);
  await ref.upsertPorts(PORTS);
  await ref.upsertRoutes(ROUTES);
}

export async function seedReference(db: Db): Promise<void> {
  const ref = referenceRepo(db);
  await ref.upsertPorts(PORTS);
  // reliability, weight and share only drive the simulation; they are not stored.
  await ref.upsertCarriers(
    CARRIERS.map((c) => ({
      id: c.id,
      name: c.name,
      free_days_demurrage: c.free_days_demurrage,
      free_days_detention: c.free_days_detention,
      tariff_tiers_per_teu: c.tariff_tiers_per_teu,
    })),
  );
  await ref.upsertTerminals(TERMINALS.map((t) => ({ id: t.id, name: t.name, port_locode: t.port_locode })));
  await ref.upsertRoutes(ROUTES);
}

export type SeedOpts = { seed?: number; today: LocalDate; count?: number };
export type SeedSummary = { shipments: number; containers: number; declarations: number; events: number; invoices: number };

export async function seedSimulated(db: Db, { seed = SIM_SEED, today, count }: SeedOpts): Promise<SeedSummary> {
  const [run] = await db.insert(ingestion_runs).values({ source: 'sim', actor: 'seed:sim' }).returning({ id: ingestion_runs.id });
  try {
    await seedReference(db);
    const sim: Simulation = simulate({ seed, today, ...(count !== undefined ? { count } : {}) });
    const ids = await shipmentsRepo(db).upsert(sim.shipments);
    // A booking that already existed keeps its id: point the children at the stored one.
    const stored = new Map(sim.shipments.map((s) => [s.id, ids.get(s.booking_ref)!]));
    const sid = <T extends { shipment_id: string }>(r: T): T => ({ ...r, shipment_id: stored.get(r.shipment_id)! });
    const summary: SeedSummary = {
      shipments: ids.size,
      containers: await containersRepo(db).upsert(sim.containers.map(sid)),
      declarations: await declarationsRepo(db).upsert(sim.declarations.map(sid)),
      events: await eventsRepo(db).upsert(sim.events.map(sid)),
      invoices: await invoicesRepo(db).upsert(sim.invoices),
    };
    const rows = Object.values(summary).reduce((a, b) => a + b, 0);
    await db.update(ingestion_runs).set({ status: 'ok', finished_at: new Date(), rows }).where(eq(ingestion_runs.id, run!.id));
    return summary;
  } catch (e) {
    await db
      .update(ingestion_runs)
      .set({ status: 'error', finished_at: new Date(), error: (e as Error).message.slice(0, 500) })
      .where(eq(ingestion_runs.id, run!.id));
    throw e;
  }
}
