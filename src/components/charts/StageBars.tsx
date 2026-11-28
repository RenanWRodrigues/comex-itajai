'use client';

import { max } from 'd3-array';
import { scaleLinear } from 'd3-scale';
import { fmtDays } from '@/domain/format';
import styles from './charts.module.css';

export type StageStat = { id: string; label: string; mean: number | null; p90?: number | null; n?: number };

type Props = { label: string; stages: readonly StageStat[] };

/**
 * Stages of the lead time (stage_breakdown), in journey order: mean in days as a bar (brand gradient) and the p90
 * as a gold tick. A stage without data shows "—" (never zero).
 */
export function StageBars({ label, stages }: Props) {
  const top = max(stages, (s) => Math.max(s.mean ?? 0, s.p90 ?? 0)) ?? 0;
  if (!stages.some((s) => s.mean !== null)) {
    return (
      <div className={styles.empty} role="img" aria-label={`${label}: sem dados`}>
        <p>Sem etapas medidas para os filtros escolhidos.</p>
      </div>
    );
  }
  const w = scaleLinear().domain([0, top || 1]).range([0, 100]).clamp(true);
  const total = stages.reduce((a, s) => a + (s.mean ?? 0), 0);
  const summary = `${label}: ${stages.map((s) => `${s.label} ${s.mean === null ? 'sem dados' : fmtDays(s.mean)}${s.p90 != null ? ` (p90 ${fmtDays(s.p90)})` : ''}`).join('; ')}. Soma das médias ${fmtDays(total)}.`;
  return (
    <div className={styles.frame} role="img" aria-label={summary}>
      <ol className={styles.bars} aria-hidden="true">
        {stages.map((s) => (
          <li key={s.id} className={styles.barRow} data-stage={s.id}>
            <span className={styles.barLabel}>{s.label}</span>
            <span className={styles.track}>
              <i className={`${styles.fill} ${styles.grad}`} style={{ width: `${s.mean === null ? 0 : w(s.mean)}%` }} />
              {s.p90 != null ? <span className={styles.p90} style={{ left: `calc(${w(s.p90)}% - 1px)` }} /> : null}
            </span>
            <span className={styles.value}>
              {s.mean === null ? '—' : fmtDays(s.mean)}
              {s.p90 != null ? <small>p90 {fmtDays(s.p90)}</small> : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
