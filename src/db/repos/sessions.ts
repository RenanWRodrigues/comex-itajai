/**
 * Auth.js database sessions read by the app (pages, API routes, CSV) and the development login. Auth.js itself writes
 * sessions through its Drizzle adapter (src/auth.ts); this repo only reads them and creates development sessions.
 */
import { randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { Role, User } from '@/lib/auth/session';
import type { Db } from '../client';
import { sessions, users } from '../schema';

export function sessionsRepo(db: Db) {
  return {
    /** The user of a valid (not expired) session token, or null. */
    async userByToken(token: string, now: Date = new Date()): Promise<User | null> {
      const [r] = await db
        .select({ id: users.id, email: users.email, role: users.role })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(and(eq(sessions.sessionToken, token), gt(sessions.expires, now)))
        .limit(1);
      return r ?? null;
    },

    /** Creates (or updates the role of) a user and opens a session for it; returns the cookie token. */
    async createSession(email: string, role: Role, days: number, now: Date = new Date(), token = randomBytes(32).toString('hex')): Promise<{ token: string; expires: Date }> {
      const [u] = await db
        .insert(users)
        .values({ email, role, emailVerified: now })
        .onConflictDoUpdate({ target: users.email, set: { role } })
        .returning({ id: users.id });
      const expires = new Date(now.getTime() + days * 86_400_000);
      await db.insert(sessions).values({ sessionToken: token, userId: u!.id, expires });
      return { token, expires };
    },

    async deleteSession(token: string): Promise<void> {
      await db.delete(sessions).where(eq(sessions.sessionToken, token));
    },
  };
}
