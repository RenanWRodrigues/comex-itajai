import type { Tone } from './tokens';
import styles from './Kpi.module.css';

/** Spoken meaning of each tone, so the state never depends on colour alone. */
export const toneLabel: Record<Tone, string> = {
  good: 'dentro da meta',
  warn: 'atenção',
  bad: 'fora da meta',
  ref: 'referência',
};

type KpiProps = {
  /** KPI id from the registry; exposed as data-kpi for tests and filters. */
  id?: string;
  label: string;
  value: string;
  note?: string;
  tone?: Tone;
};

export function Kpi({ id, label, value, note, tone }: KpiProps) {
  return (
    <div className={styles.kpi} data-kpi={id}>
      <span className={styles.label}>{label}</span>
      <b className={styles.value} data-value>
        {value}
      </b>
      {note ? (
        <i className={styles.note} data-tone={tone}>
          {note}
        </i>
      ) : null}
      {tone ? <span className="sr-only">{toneLabel[tone]}</span> : null}
    </div>
  );
}
