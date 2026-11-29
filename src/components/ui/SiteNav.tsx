'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import styles from './SiteNav.module.css';

import type { NavItem } from './navItems';

const isCurrent = (pathname: string, href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));

/** Top navigation of the dashboards (prompt 19): current page marked with aria-current, sign-out at the end. */
export function SiteNav({ items, email, signOut }: { items: readonly NavItem[]; email: string; signOut: () => Promise<void> }) {
  const pathname = usePathname() ?? '/';
  const list = useRef<HTMLUListElement>(null);
  // On narrow screens the list scrolls sideways: bring the current page into view (horizontally only, never the page).
  useEffect(() => {
    const ul = list.current;
    const cur = ul?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!ul || !cur || ul.scrollWidth <= ul.clientWidth) return;
    const a = cur.getBoundingClientRect();
    const b = ul.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right) ul.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }, [pathname]);
  return (
    <nav className={styles.nav} aria-label="Páginas">
      <ul className={styles.list} ref={list}>
        {items.map((it) => (
          <li key={it.href}>
            <Link href={it.href} className={styles.link} aria-current={isCurrent(pathname, it.href) ? 'page' : undefined}>
              {it.label}
            </Link>
          </li>
        ))}
      </ul>
      <form action={signOut} className={styles.user}>
        <span className={styles.email} title={email}>
          {email}
        </span>
        <button type="submit" className={styles.link}>
          Sair
        </button>
      </form>
    </nav>
  );
}
