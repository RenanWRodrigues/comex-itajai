/** Reference data: ports, carriers, terminals and sea routes (with waypoints for the globe). */
import { asc, inArray, sql } from 'drizzle-orm';
import type { TariffTier } from '@/domain/types';
import type { Db } from '../client';
import { carriers, ports, route_waypoints, routes, terminals } from '../schema';

export type PortRef = typeof ports.$inferSelect;
export type CarrierRef = { id: string; name: string; free_days_demurrage: number; free_days_detention: number; tariff_tiers_per_teu: TariffTier[] };
export type TerminalRef = typeof terminals.$inferSelect;
export type RouteRef = { id: string; port_locode: string; contract_transit_days: number; waypoints: [number, number][] };

export function referenceRepo(db: Db) {
  return {
    ports: () => db.select().from(ports).orderBy(asc(ports.locode)),
    carriers: () => db.select().from(carriers).orderBy(asc(carriers.id)),
    terminals: () => db.select().from(terminals).orderBy(asc(terminals.id)),

    async routes(): Promise<RouteRef[]> {
      const [rs, ws] = await Promise.all([
        db.select().from(routes).orderBy(asc(routes.id)),
        db.select().from(route_waypoints).orderBy(asc(route_waypoints.route_id), asc(route_waypoints.seq)),
      ]);
      return rs.map((r) => ({
        ...r,
        waypoints: ws.filter((w) => w.route_id === r.id).map((w) => [w.lon, w.lat] as [number, number]),
      }));
    },

    async upsertPorts(rows: readonly PortRef[]) {
      if (!rows.length) return;
      await db
        .insert(ports)
        .values([...rows])
        .onConflictDoUpdate({
          target: ports.locode,
          set: { name: sql`excluded.name`, lat: sql`excluded.lat`, lon: sql`excluded.lon`, country_iso3: sql`excluded.country_iso3` },
        });
    },

    async upsertCarriers(rows: readonly CarrierRef[]) {
      if (!rows.length) return;
      await db
        .insert(carriers)
        .values(rows.map((c) => ({ ...c })))
        .onConflictDoUpdate({
          target: carriers.id,
          set: {
            name: sql`excluded.name`,
            free_days_demurrage: sql`excluded.free_days_demurrage`,
            free_days_detention: sql`excluded.free_days_detention`,
            tariff_tiers_per_teu: sql`excluded.tariff_tiers_per_teu`,
          },
        });
    },

    async upsertTerminals(rows: readonly TerminalRef[]) {
      if (!rows.length) return;
      await db
        .insert(terminals)
        .values([...rows])
        .onConflictDoUpdate({ target: terminals.id, set: { name: sql`excluded.name`, port_locode: sql`excluded.port_locode` } });
    },

    /** Replaces each route's waypoints (a route is redefined as a whole). */
    async upsertRoutes(rows: readonly RouteRef[]) {
      if (!rows.length) return;
      await db.transaction(async (tx) => {
        await tx
          .insert(routes)
          .values(rows.map((r) => ({ id: r.id, port_locode: r.port_locode, contract_transit_days: r.contract_transit_days })))
          .onConflictDoUpdate({
            target: routes.id,
            set: { port_locode: sql`excluded.port_locode`, contract_transit_days: sql`excluded.contract_transit_days` },
          });
        await tx.delete(route_waypoints).where(inArray(route_waypoints.route_id, rows.map((r) => r.id)));
        await tx
          .insert(route_waypoints)
          .values(rows.flatMap((r) => r.waypoints.map(([lon, lat], seq) => ({ route_id: r.id, seq, lon, lat }))));
      });
    },
  };
}
