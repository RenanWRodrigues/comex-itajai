/**
 * Development/e2e fixtures: POST /api/dev/fixtures?name=bcb-atrasado writes a known scenario into the database the dev
 * server is using (the e2e server runs on an in-memory PGlite the browser cannot reach otherwise). Never in production
 * (404), never with DEV_LOGIN=off, and only for an admin session. Whitelisted scenarios only.
 */
import { NextResponse } from 'next/server';
import { getDb } from '@/db/app';
import { ingestion_runs } from '@/db/schema';
import { appNow } from '@/lib/clock';
import { devLoginEnabled } from '@/lib/auth/session';
import { requireUser } from '../../_lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY = 86_400_000;

export async function POST(req: Request) {
  if (!devLoginEnabled()) return new NextResponse(null, { status: 404 });
  const user = await requireUser(req, getDb);
  if (user?.role !== 'admin') return NextResponse.json({ error: 'Só administradores.' }, { status: 403 });
  const name = new URL(req.url).searchParams.get('name');
  const db = await getDb();
  const now = appNow().getTime();
  if (name === 'bcb-atrasado') {
    // Last successful BCB ingestion 6 days ago: beyond the 1-business-day SLA on any weekday.
    await db.insert(ingestion_runs).values({ source: 'bcb', status: 'ok', actor: 'e2e', rows: 10, started_at: new Date(now - 6 * DAY - 60_000), finished_at: new Date(now - 6 * DAY) });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'Cenário desconhecido.' }, { status: 400 });
}
