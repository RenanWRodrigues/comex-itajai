/**
 * Who is using the app — PROVISIONAL until prompt 19 (Auth.js, magic link, allowed domains).
 * Until then there is only a development login: a cookie set by /api/dev/login?role=admin|viewer, which works only
 * outside production. In production nobody is logged in, so /admin/* is closed (safe default).
 */
export type Role = 'viewer' | 'admin';
export type User = { email: string; role: Role };

export const DEV_COOKIE = 'comex_dev_user';

export function devLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV !== 'production' && env.DEV_LOGIN !== 'off';
}

/** Cookie value ("admin" | "viewer") → user; anything else → nobody. */
export function devUser(value: string | undefined): User | null {
  return value === 'admin' || value === 'viewer' ? { email: `${value}@exemplo.dev`, role: value } : null;
}

/** Only a relative path of this app (no "//host", no scheme): avoids open redirects. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?!\/)[\w\-./?=&%]*$/.test(next) ? next : '/';
}
