/** Server-side session helpers for pages, layouts and server actions (Auth.js database sessions). */
import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/app';
import { sessionsRepo } from '@/db/repos/sessions';
import { SESSION_COOKIES, safeNext, type User } from './session';

export async function getCurrentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = SESSION_COOKIES.map((n) => jar.get(n)?.value).find(Boolean);
  if (!token) return null;
  return sessionsRepo(await getDb()).userByToken(token);
}

/** The signed-in user, or a redirect to /login that comes back to `next` (pages). */
export async function requireUser(next: string): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(safeNext(next))}`);
  return user;
}

/** Admin, or /login (no session) / "acesso negado" (signed in without the role). */
export async function requireAdmin(next = '/'): Promise<User> {
  const user = await requireUser(next);
  if (user.role !== 'admin') redirect('/acesso-negado');
  return user;
}

