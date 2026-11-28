'use client';

import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { extent } from 'd3-array';
import { scaleLinear, scaleTime } from 'd3-scale';
import { line } from 'd3-shape';
import { fmtDate, fmtDec } from '@/domain/format';
import { Legend, type Swatch } from '../ui/Legend';
import { placeTooltip, Tooltip } from '../ui/Tooltip';
import { nearestIndex, rebase100, SERIES_SLOTS, summarizeSeries, tickCount, timeTickFormat, toTime, type Point } from './scale';
import { useWidth } from './useWidth';
import styles from './charts.module.css';

export type LineSeries = { name: string; points: readonly Point[] };

type Props = {
  /** Title of the chart; starts the accessible summary. */
  label: string;
  series: readonly LineSeries[];
  /** Horizontal reference line (gold, dashed), e.g. a KPI target. */
  target?: { value: number; label: string };
  /** Vertical markers on dates ("2026-10-15" or "2026-10"). */
  events?: readonly { date: string; label: string }[];
  /** Each series ÷ its first value × 100 (compare series in different units). */
  rebase?: boolean;
  /** Value format on the axis, tooltip and summary (default: 2 decimals; 1 with base 100). */
  format?: (v: number) => string;
  height?: number;
  emptyMessage?: string;
};

const SWATCHES: Swatch[] = ['cy', 'vi', 'mg', 'au'];
const slot = (i: number) => styles[`s${i % SERIES_SLOTS}`];

/** Time series in SVG (d3-scale/d3-shape). The values also need a table or text nearby (rule 8). */
export function LineChart({ label, series, target, events = [], rebase = false, format, height = 240, emptyMessage = 'Sem dados para os filtros escolhidos.' }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const fmt = format ?? ((v: number) => fmtDec(v, rebase ? 1 : 2));
  const data = useMemo(
    () =>
      series.map((s) => ({
        name: s.name,
        points: (rebase ? rebase100(s.points) : [...s.points])
          .filter((p): p is readonly [string, number] => p[1] !== null && Number.isFinite(p[1]))
          .map(([d, v]) => ({ d, t: toTime(d), v }))
          .sort((a, b) => a.t - b.t),
      })),
    [series, rebase],
  );
  const all = data.flatMap((s) => s.points);
  const [hover, setHover] = useState<{ x: number; y: number; t: number } | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipSize, setTipSize] = useState({ w: 180, h: 60 });
  useLayoutEffect(() => {
    const el = tipRef.current?.firstElementChild as HTMLElement | null | undefined;
    if (el && (el.offsetWidth !== tipSize.w || el.offsetHeight !== tipSize.h) && el.offsetWidth > 0) setTipSize({ w: el.offsetWidth, h: el.offsetHeight });
  }, [hover, tipSize]);

  const summary = `${label}${rebase ? ' (base 100)' : ''}. ${data.map((s) => summarizeSeries(s.name, s.points.map((p) => [p.d, p.v] as const), fmt)).join('. ')}${target ? `. ${target.label}: ${fmt(target.value)}` : ''}.`;

  if (!all.length) {
    return (
      <div ref={ref} className={styles.frame}>
        <div className={styles.empty} role="img" aria-label={`${label}: sem dados`}>
          <p>{emptyMessage}</p>
        </div>
      </div>
    );
  }

  const compact = width < 520;
  const m = { top: 14, right: compact ? 10 : 16, bottom: 26, left: compact ? 40 : 50 };
  const iw = Math.max(10, width - m.left - m.right);
  const ih = Math.max(10, height - m.top - m.bottom);
  const [t0, t1] = extent(all, (p) => p.t) as [number, number];
  const pad = t0 === t1 ? 15 * 86_400_000 : 0;
  const x = scaleTime().domain([t0 - pad, t1 + pad]).range([0, iw]);
  const values = [...all.map((p) => p.v), ...(target ? [target.value] : [])];
  const [v0, v1] = extent(values) as [number, number];
  const vpad = v0 === v1 ? Math.abs(v0) * 0.1 || 1 : 0;
  const y = scaleLinear().domain([v0 - vpad, v1 + vpad]).nice(tickCount(width, 'y')).range([ih, 0]);
  const path = line<{ t: number; v: number }>()
    .x((p) => x(p.t))
    .y((p) => y(p.v));
  const xFmt = timeTickFormat(t1 - t0);
  const times = [...new Set(all.map((p) => p.t))].sort((a, b) => a - b);

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const i = nearestIndex(times, x.invert(px).getTime());
    const t = times[i]!;
    setHover({ x: m.left + x(t), y: e.clientY - box.top + m.top, t });
  };

  const at = hover ? data.map((s, i) => ({ i, name: s.name, p: s.points.find((p) => p.t === hover.t) })).filter((r) => r.p) : [];
  const pos = hover ? placeTooltip(hover.x, hover.y, tipSize, { w: width, h: height }) : { left: 0, top: 0 };

  return (
    <div ref={ref} className={styles.frame}>
      <svg className={styles.svg} width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}>
        <g transform={`translate(${m.left},${m.top})`}>
          <g className={`${styles.grid} ${styles.axis}`}>
            {y.ticks(tickCount(width, 'y')).map((v) => (
              <g key={v} transform={`translate(0,${y(v)})`}>
                <line x2={iw} />
                <text x={-8} dy="0.32em" textAnchor="end">
                  {fmt(v)}
                </text>
              </g>
            ))}
          </g>
          <g className={styles.axis} transform={`translate(0,${ih})`}>
            {x.ticks(tickCount(width, 'x')).map((d) => (
              <text key={d.getTime()} x={x(d)} y={18} textAnchor="middle">
                {xFmt(d.getTime())}
              </text>
            ))}
          </g>
          {target ? (
            <g>
              <line className={styles.target} x1={0} x2={iw} y1={y(target.value)} y2={y(target.value)} />
              <text className={styles.targetText} x={iw} y={y(target.value) - 6} textAnchor="end">
                {target.label}
              </text>
            </g>
          ) : null}
          {events.map((ev) => {
            const ex = x(toTime(ev.date));
            if (ex < 0 || ex > iw) return null;
            return (
              <g key={`${ev.date}-${ev.label}`}>
                <line className={styles.event} x1={ex} x2={ex} y1={0} y2={ih} />
                <text className={styles.eventText} x={Math.min(ex + 4, iw)} y={12} textAnchor={ex > iw - 80 ? 'end' : 'start'}>
                  {ev.label}
                </text>
              </g>
            );
          })}
          {data.map((s, i) =>
            s.points.length > 1 ? (
              <path key={s.name} data-series={s.name} className={`${styles.line} ${slot(i)}`} d={path(s.points) ?? undefined} />
            ) : (
              <circle key={s.name} data-series={s.name} className={`${styles.dot} ${slot(i)}`} r={4} cx={x(s.points[0]!.t)} cy={y(s.points[0]!.v)} />
            ),
          )}
          {hover ? (
            <g aria-hidden="true">
              <line className={styles.cursor} x1={hover.x - m.left} x2={hover.x - m.left} y1={0} y2={ih} />
              {at.map((r) => (
                <circle key={r.name} className={`${styles.dot} ${slot(r.i)}`} r={4} cx={x(r.p!.t)} cy={y(r.p!.v)} />
              ))}
            </g>
          ) : null}
          <rect className={styles.overlay} width={iw} height={ih} onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </g>
      </svg>
      <div ref={tipRef} aria-hidden="true">
        <Tooltip open={hover !== null} left={pos.left} top={pos.top}>
          {hover ? (
            <>
              <b>{fmtDate(new Date(hover.t))}</b>
              {at.map((r) => (
                <div key={r.name} className={`${styles.tipRow} ${slot(r.i)}`}>
                  <i />
                  {r.name}: {fmt(r.p!.v)}
                </div>
              ))}
            </>
          ) : null}
        </Tooltip>
      </div>
      {data.length > 1 || target ? (
        <Legend
          items={[
            ...data.map((s, i) => ({ label: s.name, swatch: SWATCHES[i % SWATCHES.length]! })),
            ...(target ? [{ label: target.label, swatch: 'au' as const, shape: 'line' as const }] : []),
          ]}
        />
      ) : null}
    </div>
  );
}
