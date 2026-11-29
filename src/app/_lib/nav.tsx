import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_NAV_ITEMS, NAV_ITEMS } from '@/components/ui/navItems';
import { SiteNav } from '@/components/ui/SiteNav';
import { getDb } from '@/db/app';
import { sessionsRepo } from '@/db/repos/sessions';
import { getCurrentUser } from '@/lib/auth/server';
import { SESSION_COOKIES } from '@/lib/auth/session';

/** "Sair": deletes the database session and its cookie (e-mail and development sessions alike), then /login. */
async function signOutAction() {
  'use server';
  const jar = await cookies();
  for (const name of SESSION_COOKIES) {
    const token = jar.get(name)?.value;
    if (token) await sessionsRepo(await getDb()).deleteSession(token);
    jar.delete(name);
  }
  redirect('/login');
}

/** Server part of the navigation: shown only with a valid session; "Importar" only for admins. */
export async function Nav() {
  const user = await getCurrentUser();
  if (!user) return null;
  const items = user.role === 'admin' ? [...NAV_ITEMS, ...ADMIN_NAV_ITEMS] : NAV_ITEMS;
  return <SiteNav items={items} email={user.email} signOut={signOutAction} />;
}
