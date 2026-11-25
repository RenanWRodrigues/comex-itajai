import styles from './Legend.module.css';

export type Swatch = 'cy' | 'vi' | 'mg' | 'au' | 'grad';

export type LegendItem = { label: string; swatch: Swatch; shape?: 'line' | 'dot' };

/** Chart legend. Each item has a text label, so colour is never the only cue. */
export function Legend({ items, label = 'Legenda' }: { items: readonly LegendItem[]; label?: string }) {
  return (
    <ul className={styles.legend} aria-label={label}>
      {items.map((it) => (
        <li key={it.label}>
          <i className={`${styles.mark} ${styles[it.shape ?? 'line']} ${styles[it.swatch]}`} aria-hidden="true" />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
