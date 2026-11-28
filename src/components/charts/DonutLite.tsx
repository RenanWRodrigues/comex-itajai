'use client';

import { arc, pie, type PieArcDatum } from 'd3-shape';
import { fmtInt, fmtPct } from '@/domain/format';
import type { Tone } from '../ui/tokens';
import styles from './charts.module.css';

export type Slice = { label: string; value: number; tone: Tone };

type Props = {
  label: string;
  /** At most 4 slices (prompt 14): the smallest beyond the third are joined into "Outros". */
  slices: readonly Slice[];
  /** Big number in the middle (default: share of the first slice). */
  center?: string;
  centerLabel?: string;
  size?: number;
  format?: (v: number) => string;
};

export const MAX_SLICES = 4;

/** Keeps ≤ 4 slices: the 3 largest and the sum of the rest as "Outros" (reference tone). */
export function limitSlices(slices: readonly Slice[]): Slice[] {
  const positive = slices.filter((s) => s.value > 0);
  if (positive.length <= MAX_SLICES) return positive;
  const sorted = [...positive].sort((a, b) => b.value - a.value);
  const rest = sorted.slice(MAX_SLICES - 1);
  return [...sorted.slice(0, MAX_SLICES - 1), { label: 'Outros', value: rest.reduce((a, s) => a + s.value, 0), tone: 'ref' }];
}

/** Share donut, only for ≤ 4 slices; the legend carries label, share and value (colour is never the only cue). */
export function DonutLite({ label, slices, center, centerLabel, size = 132, format = fmtInt }: Props) {
  const list = limitSlices(slices);
  const total = list.reduce((a, s) => a + s.value, 0);
  if (!total) {
    return (
      <div className={styles.empty} role="img" aria-label={`${label}: sem dados`}>
        <p>Sem dados para os filtros escolhidos.</p>
      </div>
    );
  }
  const share = (v: number) => v / total;
  const arcs = pie<Slice>()
    .sort(null)
    .value((s) => s.value)(list);
  const r = size / 2;
  const path = arc<PieArcDatum<Slice>>()
    .innerRadius(r * 0.62)
    .outerRadius(r - 1)
    .padAngle(list.length > 1 ? 0.02 : 0);
  const summary = `${label}: ${list.map((s) => `${s.label} ${fmtPct(share(s.value))} (${format(s.value)})`).join(', ')}.`;
  return (
    <div className={styles.donut}>
      <svg width={size} height={size} role="img" aria-label={summary}>
        <g transform={`translate(${r},${r})`}>
          {arcs.map((a) => (
            <path key={a.data.label} className={`${styles.arc} ${styles[a.data.tone]}`} d={path(a) ?? undefined} />
          ))}
          <text className={styles.donutCenter} textAnchor="middle" dy={centerLabel ? '0.1em' : '0.35em'}>
            {center ?? fmtPct(share(list[0]!.value), 0)}
          </text>
          {centerLabel ? (
            <text className={styles.donutSub} textAnchor="middle" dy="1.5em">
              {centerLabel}
            </text>
          ) : null}
        </g>
      </svg>
      <ul className={styles.donutLegend} aria-hidden="true">
        {list.map((s) => (
          <li key={s.label} className={styles[s.tone]}>
            <i />
            {s.label} <b>{fmtPct(share(s.value))}</b> ({format(s.value)})
          </li>
        ))}
      </ul>
    </div>
  );
}
