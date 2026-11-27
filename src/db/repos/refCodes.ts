/** Codes discovered from the sources (table ref_codes): read with their age, write by upsert. */
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { ref_codes } from '../schema';

export type RefCode = { kind: string; key: string; code: string; label: string | null; updated_at: Date };

export function refCodesRepo(db: Db, source: string) {
  return {
    async all(kind?: string): Promise<RefCode[]> {
      const where = kind ? and(eq(ref_codes.source, source), eq(ref_codes.kind, kind)) : eq(ref_codes.source, source);
      return db.select({ kind: ref_codes.kind, key: ref_codes.key, code: ref_codes.code, label: ref_codes.label, updated_at: ref_codes.updated_at }).from(ref_codes).where(where);
    },

    async get(kind: string, key: string): Promise<RefCode | null> {
      const [r] = await db
        .select({ kind: ref_codes.kind, key: ref_codes.key, code: ref_codes.code, label: ref_codes.label, updated_at: ref_codes.updated_at })
        .from(ref_codes)
        .where(and(eq(ref_codes.source, source), eq(ref_codes.kind, kind), eq(ref_codes.key, key)));
      return r ?? null;
    },

    async set(rows: readonly { kind: string; key: string; code: string; label?: string | null }[]): Promise<void> {
      if (!rows.length) return;
      await db
        .insert(ref_codes)
        .values(rows.map((r) => ({ source, kind: r.kind, key: r.key, code: r.code, label: r.label ?? null })))
        .onConflictDoUpdate({
          target: [ref_codes.source, ref_codes.kind, ref_codes.key],
          set: { code: sql`excluded.code`, label: sql`excluded.label`, updated_at: sql`now()` },
        });
    },
  };
}
