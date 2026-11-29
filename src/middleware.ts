/**
 * Protects every page and API (prompt 19) with an OPTIMISTIC check: no Auth.js session cookie → /login (pages) or 401
 * (APIs). The cookie is only a hint: pages and APIs still validate it against the `sessions` table (database
 * sessions), so a stale or forged cookie gets nothing — the middleware never touches the database.
 * Public: /login, the Auth.js endpoints, /api/health, the development login (404 in production), the dev-only
 * catalogues (/_design, /_3d: 404 in production), /acesso-negado and static files.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIES } from '@/lib/auth/session';

const PUBLIC = [/^\/login(\/|$)/, /^\/api\/auth\//, /^\/api\/health$/, /^\/api\/dev\/login$/, /^\/_design(\/|$)/, /^\/_3d(\/|$)/, /^\/acesso-negado$/];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC.some((re) => re.test(pathname));
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();
  if (SESSION_COOKIES.some((n) => req.cookies.get(n)?.value)) return NextResponse.next();
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Faça login para acessar os dados.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const login = new URL('/login', req.url);
  login.searchParams.set('next', `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except Next's assets and public files (images, fonts, the world map, robots…).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|brand/|world/|.*\\.(?:png|jpg|jpeg|svg|webp|ico|json|txt|woff2?)$).*)'],
};
