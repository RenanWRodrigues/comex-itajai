/**
 * Protects every page and API (prompt 19) with an OPTIMISTIC check: no Auth.js session cookie → /login (pages) or 401
 * (APIs). The cookie is only a hint: pages and APIs still validate it against the `sessions` table (database
 * sessions), so a stale or forged cookie gets nothing — the middleware never touches the database.
 * Public: /login, the Auth.js endpoints, /api/health, the development login (404 in production), the dev-only
 * catalogues (/_design, /_3d: 404 in production), /acesso-negado and static files.
 * Every matched response also gets the Content-Security-Policy with a per-request nonce (src/lib/security/csp.ts).
 */
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIES } from '@/lib/auth/session';
import { buildCsp, newNonce } from '@/lib/security/csp';

const PUBLIC = [/^\/login(\/|$)/, /^\/api\/auth\//, /^\/api\/health$/, /^\/api\/dev\/login$/, /^\/_design(\/|$)/, /^\/_3d(\/|$)/, /^\/acesso-negado$/];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC.some((re) => re.test(pathname));
}

export function middleware(req: NextRequest) {
  // CSP with a fresh nonce (prompt 20): on the request so Next stamps its scripts with it, and on the response.
  const csp = buildCsp({ nonce: newNonce(), dev: process.env.NODE_ENV !== 'production' });
  const withCsp = (res: NextResponse) => (res.headers.set('Content-Security-Policy', csp), res);
  const pass = () => {
    const headers = new Headers(req.headers);
    headers.set('content-security-policy', csp);
    return withCsp(NextResponse.next({ request: { headers } }));
  };
  const { pathname, search } = req.nextUrl;
  if (isPublicPath(pathname)) return pass();
  if (SESSION_COOKIES.some((n) => req.cookies.get(n)?.value)) return pass();
  if (pathname.startsWith('/api/')) {
    return withCsp(NextResponse.json({ error: 'Faça login para acessar os dados.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } }));
  }
  const login = new URL('/login', req.url);
  login.searchParams.set('next', `${pathname}${search}`);
  return withCsp(NextResponse.redirect(login));
}

export const config = {
  // Everything except Next's assets and public files (images, fonts, the world map, robots…).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|brand/|world/|.*\\.(?:png|jpg|jpeg|svg|webp|ico|json|txt|woff2?)$).*)'],
};
