'use client';

import { max } from 'd3-array';
import { scaleLinear } from 'd3-scale';
import { fmtDec } from '@/domain/format';
import type { Tone } from '../ui/tokens';
import styles from './charts.module.css';

export type BarItem = {
  key: string;
  label: string;
  value: number | null;
  /** Semantic colour; without it the bar uses the brand gradient. */
  tone?: Tone;
  /** Second line under the label ("CNSHA · 1.366 TEUs"). */
  note?: string;
  /** Text after the value ("meta 95%"); the tone must also be said here when it matters. */
  valueNote?: string;
};

type Props = {
  label: string;
  items: readonly BarItem[];
  format?: (v: number) => string;
  /** Largest first (default) or keep the given order. */
  sort?: boolean;
  /** Fixed maximum of the scale (e.g. 1 for percentages); default: the largest value. */
  domainMax?: number;
  emptyMessage?: string;
};

/** Horizontal ranking with label and exact value on every row. */
export function BarList({ label, items, format = (v) => fmtDec(v, 1), sort = true, domainMax, emptyMessage = 'Sem dados para os filtros escolhidos.' }: Props) {
  const rows = sort ? [...items].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity)) : items;
  const top = domainMax ?? max(rows, (r) => r.value ?? 0) ?? 0;
  if (!rows.length) {
    return (
      <div className={styles.empty} role="img" aria-label={`${label}: sem dados`}>
        <p>{emptyMessage}</p>
      </div>
    );
  }
  const w = scaleLinear().domain([0, top || 1]).range([0, 100]).clamp(true);
  const summary = `${label}: ${rows.map((r) => `${r.label} ${r.value === null ? 'sem dados' : format(r.value)}${r.valueNote ? ` (${r.valueNote})` : ''}`).join('; ')}.`;
  return (
    <div className={styles.frame} role="img" aria-label={summary}>
      <ol className={styles.bars} aria-hidden="true">
        {rows.map((r) => (
          <li key={r.key} className={styles.barRow}>
            <span className={styles.barLabel} title={r.label}>
              {r.label}
              {r.note ? <small>{r.note}</small> : null}
            </span>
            <span className={styles.track}>
              <i className={`${styles.fill} ${r.tone ? styles[r.tone] : styles.grad}`} style={{ width: `${r.value === null ? 0 : w(Math.max(0, r.value))}%` }} />
            </span>
            <span className={styles.value}>
              {r.value === null ? '—' : format(r.value)}
              {r.valueNote ? <small>{r.valueNote}</small> : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
