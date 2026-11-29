/**
 * Development login: GET /api/dev/login?role=admin|viewer[&next=/caminho] opens a REAL Auth.js database session for
 * admin@exemplo.dev / viewer@exemplo.dev (no e-mail) and goes to `next`. Never in production (404) nor with
 * DEV_LOGIN=off. Used by `pnpm dev` and by the e2e `loginAs` (the session is created directly in the test database).
 */
import { NextResponse } from 'next/server';
import { getDb } from '@/db/app';
import { sessionsRepo } from '@/db/repos/sessions';
import { devEmail, devLoginEnabled, safeNext, SESSION_COOKIE, SESSION_DAYS, type Role } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!devLoginEnabled()) return new NextResponse(null, { status: 404 });
  const url = new URL(request.url);
  const role = url.searchParams.get('role');
  const res = NextResponse.redirect(new URL(safeNext(url.searchParams.get('next')), url));
  if (role !== 'admin' && role !== 'viewer') {
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }
  const { token, expires } = await sessionsRepo(await getDb()).createSession(devEmail(role as Role), role as Role, SESSION_DAYS);
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', expires });
  return res;
}
