/**
 * Development login (provisional until prompt 19): GET /api/dev/login?role=admin|viewer[&next=/caminho] sets the
 * dev session cookie and goes to `next`. Does not exist in production (404). `role=` anything else logs out.
 */
import { NextResponse } from 'next/server';
import { DEV_COOKIE, devLoginEnabled, devUser, safeNext } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  if (!devLoginEnabled()) return new NextResponse(null, { status: 404 });
  const url = new URL(request.url);
  const role = url.searchParams.get('role') ?? '';
  const res = NextResponse.redirect(new URL(safeNext(url.searchParams.get('next')), url));
  if (devUser(role)) res.cookies.set(DEV_COOKIE, role, { httpOnly: true, sameSite: 'lax', path: '/' });
  else res.cookies.delete(DEV_COOKIE);
  return res;
}
