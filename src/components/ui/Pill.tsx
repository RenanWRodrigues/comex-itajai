import type { ReactNode } from 'react';
import type { Tone } from './tokens';
import styles from './Pill.module.css';

/** Small status label. The text itself must carry the meaning ("2 dias", "atrasado"); colour only reinforces it. */
export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`${styles.pill} ${styles[tone]}`} data-tone={tone}>
      {children}
    </span>
  );
}
