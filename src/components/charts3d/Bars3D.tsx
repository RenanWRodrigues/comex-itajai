'use client';

import { useEffect, useRef, useState } from 'react';
import { createBars3D, isStaticMode, type BarCell, type Bars3DHandle, type Tip } from '@/lib/lite3d';
import { lite3dTheme } from '@/components/ui/tokens';
import { Chart3DShell, initialSpin } from './Chart3DShell';

type Props = {
  /** Column (x) and row (y) category labels, e.g. carriers × months. */
  x: readonly string[];
  y: readonly string[];
  cells: readonly BarCell[];
  max?: number;
  label: string;
  tip?: (cell: BarCell) => Tip;
  height?: number;
  testId?: string;
};

/** 3D bars for a category × category matrix. Pair it with a table holding the exact values. */
export function Bars3D({ x, y, cells, max, label, tip, height = 420, testId = 'bars3d' }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<Bars3DHandle | null>(null);
  const tipRef = useRef(tip);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    tipRef.current = tip;
  }, [tip]);

  // Axes are part of the scene geometry, so a change of categories recreates the engine.
  const axesKey = `${x.join('|')}::${y.join('|')}`;
  useEffect(() => {
    if (!host.current) return;
    const b = createBars3D(host.current, {
      theme: lite3dTheme,
      x,
      y,
      static: isStaticMode(),
      tip: (c) => tipRef.current?.(c) ?? { title: `${x[c.i] ?? ''} · ${y[c.j] ?? ''}` },
    });
    if (!b) {
      setFailed(true);
      return;
    }
    b.setSpin(initialSpin());
    handle.current = b;
    return () => {
      b.destroy();
      handle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [axesKey]);

  useEffect(() => {
    handle.current?.setData(cells, max);
  }, [cells, max, axesKey]);

  return <Chart3DShell label={label} testId={testId} height={height} hostRef={host} handle={handle} failed={failed} />;
}
