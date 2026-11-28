'use client';

import { fmtInt, fmtPct } from '@/domain/format';
import type { Tone } from '../ui/tokens';
import styles from './charts.module.css';

export type StackSegment = { key: string; label: string; value: number; tone: Tone; note?: string };

type Props = { label: string; segments: readonly StackSegment[]; format?: (v: number) => string };

/** One horizontal bar split by share (customs channels); the legend gives label, share and count. */
export function StackedBar({ label, segments, format = fmtInt }: Props) {
  const total = segments.reduce((a, s) => a + Math.max(0, s.value), 0);
  if (!total) {
    return (
      <div className={styles.empty} role="img" aria-label={`${label}: sem dados`}>
        <p>Sem dados para os filtros escolhidos.</p>
      </div>
    );
  }
  const share = (v: number) => Math.max(0, v) / total;
  const summary = `${label}: ${segments.map((s) => `${s.label} ${fmtPct(share(s.value))} (${format(s.value)})`).join(', ')}.`;
  return (
    <div className={styles.frame} role="img" aria-label={summary}>
      <div className={styles.stack} aria-hidden="true">
        {segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <i key={s.key} className={styles[s.tone]} style={{ width: `${share(s.value) * 100}%` }} />
          ))}
      </div>
      <ul className={styles.stackLegend} aria-hidden="true">
        {segments.map((s) => (
          <li key={s.key} className={styles[s.tone]}>
            <i />
            {s.label} <b>{fmtPct(share(s.value))}</b> ({format(s.value)}){s.note ? ` · ${s.note}` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}
