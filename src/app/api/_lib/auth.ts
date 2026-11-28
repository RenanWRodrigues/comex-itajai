/**
 * `requireUser()` STUB until prompt 19 (Auth.js): the user comes from the development cookie set by
 * /api/dev/login, read from the request's Cookie header (route handlers can be called directly in tests).
 * In production the development login is off, so every route except /api/health answers 401 — the safe default.
 */
import { DEV_COOKIE, devLoginEnabled, devUser, type User } from '@/lib/auth/session';

export function cookieValue(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function requireUser(req: Request, env: Record<string, string | undefined> = process.env): User | null {
  if (!devLoginEnabled(env)) return null;
  return devUser(cookieValue(req.headers.get('cookie'), DEV_COOKIE));
}
