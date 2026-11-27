/** Server-side session helpers for pages, server actions and route handlers (provisional — see session.ts). */
import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { DEV_COOKIE, devLoginEnabled, devUser, type User } from './session';

export async function getCurrentUser(): Promise<User | null> {
  if (!devLoginEnabled()) return null;
  return devUser((await cookies()).get(DEV_COOKIE)?.value);
}

/** Admin or the "acesso negado" page (pages and server actions). */
export async function requireAdmin(): Promise<User> {
  const user = await getCurrentUser();
  if (user?.role !== 'admin') redirect('/acesso-negado');
  return user;
}
