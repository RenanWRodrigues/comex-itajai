/**
 * Vessel calls (ANTAQ). `list` feeds the berth_wait KPI (src/domain); `aggregate` only counts and sums
 * cargo per month or terminal — waiting times are a KPI and stay in the domain.
 */
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { LocalDate, PortCallRow } from '@/domain/types';
import type { Db } from '../client';
import { chunks, inRange, iso, periodRange, toDate } from '../filters';
import { port_calls as pc } from '../schema';
import { TIME_ZONE } from '@/domain/time';

export type PortCallFilters = { port?: string; terminal?: string; from?: LocalDate; to?: LocalDate };
export type PortCallRecord = PortCallRow & { external_id: string; port_locode: string; vessel: string | null };
export type PortCallInput = PortCallRow & { external_id: string; port_locode: string; vessel?: string | null };
export type PortCallAggregate = { key: string | null; calls: number; cargo_tonnes: number };

function conditions(f: PortCallFilters): SQL[] {
  const where: SQL[] = [];
  if (f.port) where.push(eq(pc.port_locode, f.port));
  if (f.terminal) where.push(eq(pc.terminal_id, f.terminal));
  const r = periodRange(f);
  if (r) where.push(inRange(pc.berthed_at, r));
  return where;
}

export function portCallsRepo(db: Db) {
  return {
    /** Calls that berthed in the period. */
    async list(f: PortCallFilters = {}): Promise<PortCallRecord[]> {
      const rows = await db.select().from(pc).where(and(...conditions(f))).orderBy(pc.berthed_at);
      return rows.map((r) => ({
        external_id: r.external_id,
        port_locode: r.port_locode,
        terminal_id: r.terminal_id,
        vessel: r.vessel,
        arrived_at: iso(r.arrived_at),
        berthed_at: iso(r.berthed_at),
        unberthed_at: iso(r.unberthed_at),
        cargo_tonnes: r.cargo_tonnes,
      }));
    },

    /** Calls and cargo by local month of berthing ("yyyy-MM") or by terminal. */
    async aggregate(f: PortCallFilters & { by: 'month' | 'terminal' }): Promise<PortCallAggregate[]> {
      const key =
        f.by === 'month'
          ? sql<string | null>`to_char(${pc.berthed_at} at time zone ${TIME_ZONE}, 'YYYY-MM')`
          : sql<string | null>`${pc.terminal_id}`;
      const rows = await db
        .select({ key, calls: sql<number>`count(*)::int`, cargo: sql<string | null>`sum(${pc.cargo_tonnes})` })
        .from(pc)
        .where(and(...conditions(f)))
        // By position: the time zone is a bind parameter, so repeating the expression would not match in GROUP BY.
        .groupBy(sql`1`)
        .orderBy(sql`1`);
      return rows.map((r) => ({ key: r.key, calls: r.calls, cargo_tonnes: Number(r.cargo ?? 0) }));
    },

    async upsert(rows: readonly PortCallInput[]): Promise<number> {
      let n = 0;
      for (const part of chunks(rows, 500)) {
        const out = await db
          .insert(pc)
          .values(
            part.map((r) => ({
              external_id: r.external_id,
              port_locode: r.port_locode,
              terminal_id: r.terminal_id ?? null,
              vessel: r.vessel ?? null,
              arrived_at: toDate(r.arrived_at),
              berthed_at: toDate(r.berthed_at),
              unberthed_at: toDate(r.unberthed_at),
              cargo_tonnes: r.cargo_tonnes ?? null,
            })),
          )
          .onConflictDoUpdate({
            target: pc.external_id,
            set: {
              port_locode: sql`excluded.port_locode`,
              terminal_id: sql`excluded.terminal_id`,
              vessel: sql`excluded.vessel`,
              arrived_at: sql`excluded.arrived_at`,
              berthed_at: sql`excluded.berthed_at`,
              unberthed_at: sql`excluded.unberthed_at`,
              cargo_tonnes: sql`excluded.cargo_tonnes`,
            },
          })
          .returning({ id: pc.id });
        n += out.length;
      }
      return n;
    },
  };
}
