import { useId, type ReactNode } from 'react';
import styles from './Card.module.css';

type CardProps = {
  title: string;
  subtitle?: string;
  /** Controls shown at the top-right (e.g. 3D Pausar/Girar buttons). */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
};

/** Glass card: 17 px/700 title + 13 px dim subtitle (skill ylumora-design). Labelled region for screen readers. */
export function Card({ title, subtitle, actions, children, className }: CardProps) {
  const id = useId();
  return (
    <section className={[styles.card, className].filter(Boolean).join(' ')} aria-labelledby={id}>
      <div className={styles.head}>
        <h2 id={id} className={styles.title}>
          {title}
          {subtitle ? <small className={styles.subtitle}>{subtitle}</small> : null}
        </h2>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
