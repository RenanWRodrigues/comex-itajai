/**
 * Comex Stat monthly base. Values are stored in cents and returned in US$ units (domain ComexRow).
 * A month belongs to a period when its first day does (docs/KPIS.md). `aggregate` only sums; ratios and
 * indices (price/kg, share, HHI…) are computed by src/domain.
 */
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { ComexRow, Flow, LocalDate } from '@/domain/types';
import type { Db } from '../client';
import { chunks } from '../filters';
import { comex_monthly as cm } from '../schema';

export type ComexFilters = { flow?: Flow; from?: LocalDate; to?: LocalDate; uf?: string; urf?: string; country?: string; sh4?: string };
export const COMEX_GROUPS = ['ym', 'country_iso3', 'sh4', 'uf', 'urf', 'via'] as const;
export type ComexGroup = (typeof COMEX_GROUPS)[number];
export type ComexAggregate = { key: string | null; fob_usd: number; kg: number; freight_usd: number | null; rows: number };

function conditions(f: ComexFilters): SQL[] {
  const where: SQL[] = [];
  if (f.flow) where.push(eq(cm.flow, f.flow));
  if (f.uf) where.push(eq(cm.uf, f.uf));
  if (f.urf) where.push(eq(cm.urf, f.urf));
  if (f.country) where.push(eq(cm.country_iso3, f.country));
  if (f.sh4) where.push(eq(cm.sh4, f.sh4));
  if (f.from) where.push(sql`(${cm.ym} || '-01') >= ${f.from}`);
  if (f.to) where.push(sql`(${cm.ym} || '-01') <= ${f.to}`);
  return where;
}

export function comexRepo(db: Db) {
  return {
    async rows(f: ComexFilters = {}): Promise<ComexRow[]> {
      const rows = await db.select().from(cm).where(and(...conditions(f))).orderBy(cm.ym);
      return rows.map((r) => ({
        year_month: r.ym,
        flow: r.flow,
        country_iso3: r.country_iso3,
        ncm: r.ncm,
        sh4: r.sh4,
        uf: r.uf,
        urf: r.urf,
        via: r.via,
        municipality: r.municipality,
        fob_usd: r.fob_cents / 100,
        kg: r.kg,
        freight_usd: r.freight_cents === null ? null : r.freight_cents / 100,
      }));
    },

    /** Sums by one column, largest FOB first. */
    async aggregate(f: ComexFilters & { by: ComexGroup }): Promise<ComexAggregate[]> {
      const key = cm[f.by];
      const rows = await db
        .select({
          key,
          fob: sql<string>`sum(${cm.fob_cents})`,
          kg: sql<string>`sum(${cm.kg})`,
          freight: sql<string | null>`sum(${cm.freight_cents})`,
          rows: sql<number>`count(*)::int`,
        })
        .from(cm)
        .where(and(...conditions(f)))
        .groupBy(key)
        .orderBy(sql`sum(${cm.fob_cents}) desc`, key);
      return rows.map((r) => ({
        key: r.key,
        fob_usd: Number(r.fob) / 100,
        kg: Number(r.kg),
        freight_usd: r.freight === null ? null : Number(r.freight) / 100,
        rows: r.rows,
      }));
    },

    /** Insert or update by (ym, flow, country, sh4, uf, urf, via) — empty columns compare as equal. */
    async upsert(rows: readonly ComexRow[]): Promise<number> {
      let n = 0;
      for (const part of chunks(rows, 500)) {
        const out = await db
          .insert(cm)
          .values(
            part.map((r) => ({
              ym: r.year_month,
              flow: r.flow,
              country_iso3: r.country_iso3 ?? null,
              sh4: r.sh4 ?? null,
              ncm: r.ncm ?? null,
              uf: r.uf ?? null,
              urf: r.urf ?? null,
              via: r.via ?? null,
              municipality: r.municipality ?? null,
              fob_cents: Math.round(r.fob_usd * 100),
              kg: r.kg,
              freight_cents: r.freight_usd == null ? null : Math.round(r.freight_usd * 100),
            })),
          )
          .onConflictDoUpdate({
            target: [cm.ym, cm.flow, cm.country_iso3, cm.sh4, cm.uf, cm.urf, cm.via],
            set: {
              ncm: sql`excluded.ncm`,
              municipality: sql`excluded.municipality`,
              fob_cents: sql`excluded.fob_cents`,
              kg: sql`excluded.kg`,
              freight_cents: sql`excluded.freight_cents`,
              updated_at: sql`now()`,
            },
          })
          .returning({ id: cm.id });
        n += out.length;
      }
      return n;
    },
  };
}
