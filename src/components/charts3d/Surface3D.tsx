'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createSurface3D,
  isStaticMode,
  type Surface3DHandle,
  type SurfaceGrid,
  type SurfaceQuad,
  type Tip,
} from '@/lib/lite3d';
import { lite3dTheme } from '@/components/ui/tokens';
import { Chart3DShell, initialSpin } from './Chart3DShell';

type Props = {
  /** Column (x) and row (y) labels; `grid[j][i]` is the value at row j, column i. */
  x: readonly string[];
  y: readonly string[];
  grid: SurfaceGrid;
  max?: number;
  label: string;
  tip?: (quad: SurfaceQuad) => Tip;
  height?: number;
  testId?: string;
};

/** 3D surface z = f(x, y). Pair it with a table holding the exact values. */
export function Surface3D({ x, y, grid, max, label, tip, height = 420, testId = 'surface3d' }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<Surface3DHandle | null>(null);
  const tipRef = useRef(tip);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    tipRef.current = tip;
  }, [tip]);

  const axesKey = `${x.join('|')}::${y.join('|')}`;
  useEffect(() => {
    if (!host.current) return;
    const s = createSurface3D(host.current, {
      theme: lite3dTheme,
      x,
      y,
      static: isStaticMode(),
      tip: (q) => tipRef.current?.(q) ?? { title: `${x[q.i] ?? ''} · ${y[q.j] ?? ''}` },
    });
    if (!s) {
      setFailed(true);
      return;
    }
    s.setSpin(initialSpin());
    handle.current = s;
    return () => {
      s.destroy();
      handle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [axesKey]);

  useEffect(() => {
    handle.current?.setData(grid, max);
  }, [grid, max, axesKey]);

  return <Chart3DShell label={label} testId={testId} height={height} hostRef={host} handle={handle} failed={failed} />;
}
