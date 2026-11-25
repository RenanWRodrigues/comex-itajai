import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { Sky } from './sky/Sky';
import { SourceBadge, type SourceKind } from './SourceBadge';
import { splitHighlight } from './highlight';
import styles from './DashboardShell.module.css';

type Props = {
  /** Page name shown at the top-right, e.g. "Comex Marítimo · Itajaí–Navegantes". */
  section: string;
  subtitle?: string;
  /** The finding, recalculated with the filters: "OTIF de 77,1% e US$ 82 mil em demurrage". */
  headline: string;
  /** At most one word/number of the headline painted with the title gradient. */
  highlight?: string;
  lede?: ReactNode;
  source?: SourceKind;
  filters?: ReactNode;
  /** Right side of the filter bar, e.g. "Atualizado em 24/11/2026". */
  updated?: string;
  children: ReactNode;
};

/** Frame of every dashboard page: space background, header, headline, filters, then content (docs/DESIGN_SYSTEM.md "Layout"). */
export function DashboardShell({
  section,
  subtitle,
  headline,
  highlight,
  lede,
  source,
  filters,
  updated,
  children,
}: Props) {
  const parts = splitHighlight(headline, highlight);
  return (
    <>
      <Sky />
      <div className={styles.wrap}>
        <header className={styles.header}>
          <Logo />
          <div className={styles.section}>
            <b>{section}</b>
            {subtitle ? <span>{subtitle}</span> : null}
          </div>
        </header>
        <main>
          <h1 className={styles.headline}>
            {parts ? (
              <>
                {parts[0]}
                <em>{parts[1]}</em>
                {parts[2]}
              </>
            ) : (
              headline
            )}
          </h1>
          {lede || source ? (
            <p className={styles.lede}>
              {lede}
              {source ? (
                <>
                  {' '}
                  <SourceBadge kind={source} />
                </>
              ) : null}
            </p>
          ) : null}
          {filters || updated ? (
            <div className={styles.filters} role="search" aria-label="Filtros">
              {filters}
              {updated ? <span className={styles.updated}>{updated}</span> : null}
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </>
  );
}
