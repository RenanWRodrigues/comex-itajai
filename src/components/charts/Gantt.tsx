'use client';

import { scaleTime } from 'd3-scale';
import { fmtDate, fmtDays } from '@/domain/format';
import { elapsedDays } from '@/domain/time';
import type { Instant } from '@/domain/types';
import styles from './charts.module.css';

export type GanttStage = {
  id: string;
  label: string;
  start: Instant | null;
  /** null = still running (ends "now", drawn hatched). */
  end: Instant | null;
  /** Expected duration in days; above it the stage is late. */
  slaDays?: number;
};

export type GanttRow = GanttStage & { days: number | null; open: boolean; late: boolean; overDays: number };

/** Duration of each stage and whether it went over its SLA (open stages count up to `now`). */
export function ganttRows(stages: readonly GanttStage[], now: Instant): GanttRow[] {
  return stages.map((s) => {
    if (!s.start) return { ...s, days: null, open: false, late: false, overDays: 0 };
    const open = s.end === null;
    const days = Math.max(0, elapsedDays(s.start, s.end ?? now));
    const over = s.slaDays === undefined ? 0 : days - s.slaDays;
    return { ...s, days, open, late: over > 0, overDays: Math.max(0, over) };
  });
}

type Props = { label: string; stages: readonly GanttStage[]; now?: Instant };

/** Timeline of one shipment by stage; a stage beyond its SLA is pink with the excess written out. */
export function Gantt({ label, stages, now = new Date().toISOString() }: Props) {
  const rows = ganttRows(stages, now);
  const timed = rows.filter((r) => r.start);
  if (!timed.length) {
    return (
      <div className={styles.empty} role="img" aria-label={`${label}: sem dados`}>
        <p>Nenhuma etapa registrada para este embarque.</p>
      </div>
    );
  }
  const t0 = Math.min(...timed.map((r) => Date.parse(r.start!)));
  const t1 = Math.max(...timed.map((r) => Date.parse(r.end ?? now)));
  const x = scaleTime()
    .domain([t0, t1 > t0 ? t1 : t0 + 86_400_000])
    .range([0, 100]);
  const describe = (r: GanttRow) =>
    r.days === null
      ? `${r.label} sem registro`
      : `${r.label} ${fmtDays(r.days)}${r.open ? ' (em andamento)' : ''}${r.late ? `, ${fmtDays(r.overDays)} acima do prazo de ${fmtDays(r.slaDays!)}` : ''}`;
  const late = rows.filter((r) => r.late);
  const summary = `${label}, de ${fmtDate(new Date(t0))} a ${fmtDate(new Date(t1))}: ${rows.map(describe).join('; ')}.${late.length ? ` Estourou: ${late.map((r) => r.label).join(', ')}.` : ' Nenhuma etapa acima do prazo.'}`;
  return (
    <div className={styles.frame} role="img" aria-label={summary}>
      <ol className={styles.gantt} aria-hidden="true">
        {rows.map((r) => (
          <li key={r.id} className={styles.ganttRow} data-stage={r.id}>
            <span className={styles.barLabel}>{r.label}</span>
            <span className={styles.lane}>
              {r.start ? (
                <span
                  className={styles.span}
                  data-late={String(r.late)}
                  data-open={String(r.open)}
                  style={{ left: `${x(Date.parse(r.start))}%`, width: `${Math.max(0.6, x(Date.parse(r.end ?? now)) - x(Date.parse(r.start)))}%` }}
                />
              ) : null}
            </span>
            <span className={`${styles.value} ${r.late ? styles.late : ''}`}>
              {r.days === null ? '—' : fmtDays(r.days)}
              {r.late ? <small className={styles.late}>+{fmtDays(r.overDays)}</small> : r.open ? <small>em andamento</small> : null}
            </span>
          </li>
        ))}
      </ol>
      <div className={styles.ganttAxis} aria-hidden="true">
        <span>{fmtDate(new Date(t0))}</span>
        <span>{fmtDate(new Date(t1))}</span>
      </div>
    </div>
  );
}
