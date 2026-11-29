/**
 * Session of an API request (prompt 19): the Auth.js session cookie, validated against the `sessions` table.
 * Reads the Request's Cookie header (route handlers can be called directly in tests).
 */
import type { Db } from '@/db/client';
import { sessionsRepo } from '@/db/repos/sessions';
import { sessionTokenFrom, type User } from '@/lib/auth/session';

export async function requireUser(req: Request, db: () => Promise<Db>): Promise<User | null> {
  const token = sessionTokenFrom(req.headers.get('cookie'));
  if (!token) return null;
  return sessionsRepo(await db()).userByToken(token);
}
