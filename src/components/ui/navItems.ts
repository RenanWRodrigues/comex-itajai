/**
 * Pages of the top navigation. A plain module (not 'use client'): the server layout reads the list and the client
 * SiteNav renders it — a value exported from a client module reaches a Server Component as a reference, not data.
 */
export type NavItem = { href: string; label: string };

/** Pages every signed-in user sees; "Importar" is added for admins by the layout. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Torre' },
  { href: '/brasil', label: 'Brasil' },
  { href: '/porto', label: 'Porto' },
  { href: '/rotas', label: 'Rotas' },
  { href: '/prazos', label: 'Prazos' },
  { href: '/demurrage', label: 'Demurrage' },
  { href: '/fontes', label: 'Fontes' },
];

export const ADMIN_NAV_ITEMS: readonly NavItem[] = [{ href: '/admin/importar', label: 'Importar' }];
