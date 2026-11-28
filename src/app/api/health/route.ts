/**
 * GET /api/health — PUBLIC (no session): database reachable? and freshness of each source (status, last successful
 * ingestion, deadline). Only that: no row of data, no error message, no configuration value. 503 when the database
 * does not answer. Not cached: monitoring wants the current state.
 */
import { sql } from 'drizzle-orm';
import { getDb } from '@/db/app';
import { defaultFreshSources, freshnessAll, SLA, SOURCE_NAME, type FreshSource } from '@/jobs/freshness';
import { appNow } from '@/lib/clock';
import { createLogger } from '@/lib/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type HealthResponse = {
  status: 'ok' | 'degraded' | 'down';
  db: 'ok' | 'down';
  checked_at: string;
  sources: { source: FreshSource; name: string; sla: string; status: 'ok' | 'late' | 'never'; last_success: string | null; deadline: string | null }[];
};

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(): Promise<Response> {
  const now = appNow();
  const checked_at = now.toISOString();
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    const fresh = await freshnessAll(db, checked_at, defaultFreshSources());
    const body: HealthResponse = {
      status: fresh.every((f) => f.status === 'ok') ? 'ok' : 'degraded',
      db: 'ok',
      checked_at,
      sources: fresh.map((f) => ({
        source: f.source,
        name: SOURCE_NAME[f.source],
        sla: SLA[f.source].label,
        status: f.status,
        last_success: f.lastSuccess,
        deadline: f.deadline,
      })),
    };
    return Response.json(body, { headers: NO_STORE });
  } catch (e) {
    createLogger().error('health.db_down', { error: (e as Error)?.name ?? 'Error' });
    const body: HealthResponse = { status: 'down', db: 'down', checked_at, sources: [] };
    return Response.json(body, { status: 503, headers: NO_STORE });
  }
}
