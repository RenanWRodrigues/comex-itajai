/**
 * Freshness of each source from ingestion_runs. The rules (SLA per source, business days, Siscomex business hours)
 * are pure and live in domain/freshness.ts; this module only reads the last successful run of each source.
 */
import { and, eq, max } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { ingestion_runs } from '@/db/schema';
import { freshness, type Freshness, type FreshSource } from '@/domain/freshness';
import type { Instant } from '@/domain/types';

export * from '@/domain/freshness';

/** Freshness of the given sources from ingestion_runs (last run with status ok). */
export async function freshnessAll(db: Db, now: Instant, sources: readonly FreshSource[]): Promise<Freshness[]> {
  const rows = await db
    .select({ source: ingestion_runs.source, last: max(ingestion_runs.finished_at) })
    .from(ingestion_runs)
    .where(and(eq(ingestion_runs.status, 'ok')))
    .groupBy(ingestion_runs.source);
  const last = new Map(rows.map((r) => [r.source, r.last]));
  return sources.map((s) => {
    const l = last.get(s);
    return freshness(s, { lastSuccess: l ? new Date(l).toISOString() : null, now });
  });
}
