/**
 * Who is using the app (prompt 19): pure rules shared by Auth.js (src/auth.ts), the middleware, pages and API routes.
 * Sessions are Auth.js DATABASE sessions: the cookie holds only a random token; the user and the expiry live in the
 * `sessions` table (db/repos/sessions.ts). Nothing here reads the database or the request.
 */
export type Role = 'viewer' | 'admin';
export type User = { id: string; email: string; role: Role };

/** Auth.js session cookie names (the `__Secure-` one over HTTPS). */
export const SESSION_COOKIES = ['__Secure-authjs.session-token', 'authjs.session-token'] as const;
export const SESSION_COOKIE = 'authjs.session-token';
export const SESSION_DAYS = 30;

type Env = Record<string, string | undefined>;

const list = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/**
 * Who can sign in: e-mails of the domains in ALLOWED_EMAIL_DOMAINS (comma-separated, exact domain) and the exact
 * addresses in ALLOWED_EMAILS (comma-separated — one person on a public provider such as gmail.com, without opening
 * the whole provider). Both empty or unset → nobody (fail closed): the development login (devLoginEnabled) is the
 * only way in until it is configured.
 */
export function isAllowedEmail(email: string | null | undefined, env: Env = process.env): boolean {
  const addr = (email ?? '').trim().toLowerCase();
  const m = /^[^@\s]+@([^@\s]+)$/.exec(addr);
  if (!m) return false;
  return list(env.ALLOWED_EMAIL_DOMAINS).includes(m[1]!) || list(env.ALLOWED_EMAILS).includes(addr);
}

/** "Entrar com Google" exists only where both AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are set (Auth.js reads them). */
export function googleLoginEnabled(env: Env = process.env): boolean {
  return !!env.AUTH_GOOGLE_ID?.trim() && !!env.AUTH_GOOGLE_SECRET?.trim();
}

/**
 * The Auth.js signIn gate, for every provider: the address must be on the access lists (isAllowedEmail). With Google
 * the address must also be verified by Google (`email_verified`), because Google accounts are linked to an existing
 * user by e-mail (src/auth.ts) — an unverified address could otherwise take over that user.
 */
export function canSignIn(a: { email: string | null | undefined; provider: string | undefined; emailVerified?: boolean }, env: Env = process.env): boolean {
  if (a.provider === 'google' && a.emailVerified !== true) return false;
  return isAllowedEmail(a.email, env);
}

/** ADMIN_EMAILS (comma-separated) become `admin` on their first sign-in; everyone else is `viewer`. */
export function roleFor(email: string, env: Env = process.env): Role {
  return list(env.ADMIN_EMAILS).includes(email.trim().toLowerCase()) ? 'admin' : 'viewer';
}

/** Development login (/api/dev/login): never in production; DEV_LOGIN=off turns it off elsewhere too. */
export function devLoginEnabled(env: Env = process.env): boolean {
  return env.NODE_ENV !== 'production' && env.DEV_LOGIN !== 'off';
}

/** E-mail of the development user of a role. */
export const devEmail = (role: Role) => `${role}@exemplo.dev`;

/** Only a relative path of this app (no "//host", no scheme): avoids open redirects. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?!\/)[\w\-./?=&%]*$/.test(next) ? next : '/';
}

export function cookieValue(header: string | null | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/** Session token from a Cookie header (secure name first). */
export function sessionTokenFrom(header: string | null | undefined): string | undefined {
  for (const name of SESSION_COOKIES) {
    const v = cookieValue(header, name);
    if (v) return v;
  }
  return undefined;
}
