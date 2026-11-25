'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createGlobe,
  isStaticMode,
  loadWorld,
  type FrameStats,
  type GlobeBar,
  type GlobeHandle,
  type GlobeOrigin,
  type GlobeRoute,
  type LonLat,
} from '@/lib/lite3d';
import { lite3dTheme } from '@/components/ui/tokens';
import { Chart3DShell, initialSpin } from './Chart3DShell';

declare global {
  interface Window {
    /** Frame cost of the most recent globe, read by the performance e2e test. */
    __lite3dStats?: FrameStats;
  }
}

type Props = {
  routes: readonly GlobeRoute[];
  bars: readonly GlobeBar[];
  origin?: GlobeOrigin;
  /** Accessible summary, e.g. "Rotas marítimas de Itajaí: 13 rotas, Xangai com mais TEUs". */
  label: string;
  center?: LonLat;
  highlight?: string;
  height?: number;
  onBarClick?: (bar: GlobeBar) => void;
};

/** Rotating route globe. Pair it with a table holding the exact values (CLAUDE.md rule 8). */
export function Globe({ routes, bars, origin, label, center, highlight = 'Brazil', height = 500, onBarClick }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<GlobeHandle | null>(null);
  const clickRef = useRef(onBarClick);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    clickRef.current = onBarClick;
  }, [onBarClick]);

  useEffect(() => {
    if (!host.current) return;
    const g = createGlobe(host.current, {
      theme: lite3dTheme,
      highlight,
      static: isStaticMode(),
      ...(center ? { center } : {}),
      onStats: (s) => {
        window.__lite3dStats = s;
      },
      onBarClick: (b) => clickRef.current?.(b),
    });
    if (!g) {
      setFailed(true);
      return;
    }
    g.setSpin(initialSpin());
    handle.current = g;
    let alive = true;
    void loadWorld().then((w) => {
      if (alive) g.setWorld(w);
    });
    return () => {
      alive = false;
      g.destroy();
      handle.current = null;
    };
    // Engine is created once; data flows through setData below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    handle.current?.setData({ routes, bars, origin: origin ?? null });
  }, [routes, bars, origin]);

  return <Chart3DShell label={label} testId="globe" height={height} hostRef={host} handle={handle} failed={failed} />;
}
