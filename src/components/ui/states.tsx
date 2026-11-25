'use client';

import styles from './states.module.css';
import controls from './controls.module.css';

/** Empty data: explain which filter produced nothing (skill ylumora-design, item 8). */
export function EmptyState({ message }: { message: string }) {
  return (
    <div role="status" className={styles.box}>
      <p>{message}</p>
    </div>
  );
}

/** Load error with a retry action. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className={`${styles.box} ${styles.error}`}>
      <p>{message}</p>
      {onRetry ? (
        <button type="button" className={controls.button} onClick={onRetry}>
          Tentar de novo
        </button>
      ) : null}
    </div>
  );
}

/** Loading placeholder; announced once as "Carregando…". */
export function Skeleton({ lines = 3, label = 'Carregando…' }: { lines?: number; label?: string }) {
  return (
    <div role="status" className={styles.skeleton} aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className={styles.bar} aria-hidden="true" />
      ))}
    </div>
  );
}
