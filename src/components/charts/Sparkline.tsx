'use client';

import { extent } from 'd3-array';
import { scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import { fmtDec } from '@/domain/format';
import type { Tone } from '../ui/tokens';
import { useWidth } from './useWidth';
import styles from './charts.module.css';

type Props = {
  /** Accessible name ("OTD das últimas 12 semanas"). */
  label: string;
  values: readonly (number | null)[];
  tone?: Tone;
  height?: number;
  format?: (v: number) => string;
};

/** Small trend line next to a KPI: no axes, last point marked; the summary says first, last, min and max. */
export function Sparkline({ label, values, tone = 'good', height = 32, format = (v) => fmtDec(v, 1) }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>(120);
  const pts = values.map((v, i) => ({ i, v })).filter((p): p is { i: number; v: number } => p.v !== null && Number.isFinite(p.v));
  if (pts.length < 2) {
    return (
      <div ref={ref} className={styles.frame}>
        <span role="img" aria-label={`${label}: dados insuficientes`} className={styles.value}>
          —
        </span>
      </div>
    );
  }
  const x = scaleLinear().domain([0, values.length - 1]).range([2, width - 4]);
  const [lo, hi] = extent(pts, (p) => p.v) as [number, number];
  const y = scaleLinear().domain(lo === hi ? [lo - 1, hi + 1] : [lo, hi]).range([height - 4, 4]);
  const d = line<{ i: number; v: number }>()
    .x((p) => x(p.i))
    .y((p) => y(p.v))(pts);
  const last = pts.at(-1)!;
  const summary = `${label}: de ${format(pts[0]!.v)} a ${format(last.v)}, mínimo ${format(lo)} e máximo ${format(hi)}.`;
  return (
    <div ref={ref} className={styles.frame}>
      <svg className={`${styles.spark} ${styles[tone]}`} width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}>
        <path className={styles.line} d={d ?? undefined} />
        <circle className={styles.dot} r={3} cx={x(last.i)} cy={y(last.v)} />
      </svg>
    </div>
  );
}
