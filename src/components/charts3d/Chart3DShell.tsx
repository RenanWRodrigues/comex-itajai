'use client';

import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { isStaticMode, prefersReducedMotion } from '@/lib/lite3d';
import controls from '@/components/ui/controls.module.css';
import styles from './Chart3DShell.module.css';

/** What every 3D chart can do from the toolbar. */
export type Chart3DControls = { setSpin(on: boolean): void; zoom(factor: number): void; home(): void };

type Props = {
  /** Accessible summary of the chart (canvas is exposed as role="img"). */
  label: string;
  testId: string;
  height: number;
  hostRef: RefObject<HTMLDivElement | null>;
  handle: RefObject<Chart3DControls | null>;
  /** True when the browser could not create a 2D canvas: show the text fallback instead. */
  failed: boolean;
  children?: ReactNode;
};

/** Should charts start rotating? Not with reduced motion nor in static (screenshot) mode. */
export function initialSpin() {
  return !prefersReducedMotion() && !isStaticMode();
}

/** Frame shared by Globe, Bars3D and Surface3D: canvas host, controls and the no-canvas fallback. */
export function Chart3DShell({ label, testId, height, hostRef, handle, failed, children }: Props) {
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    setSpinning(initialSpin());
  }, []);

  const toggle = () => {
    const next = !spinning;
    setSpinning(next);
    handle.current?.setSpin(next);
  };

  return (
    <div className={styles.frame} data-testid={testId}>
      <div className={styles.tools} aria-label={`Controles: ${label}`} role="toolbar">
        <button type="button" className={controls.button} onClick={toggle} aria-pressed={spinning}>
          {spinning ? 'Pausar' : 'Girar'}
        </button>
        <button type="button" className={controls.button} aria-label="Aproximar" onClick={() => handle.current?.zoom(1.2)}>
          +
        </button>
        <button type="button" className={controls.button} aria-label="Afastar" onClick={() => handle.current?.zoom(1 / 1.2)}>
          −
        </button>
        <button type="button" className={controls.button} onClick={() => handle.current?.home()}>
          Centralizar
        </button>
      </div>
      <div ref={hostRef} className={styles.host} style={{ height }} role="img" aria-label={label}>
        {failed ? (
          <p className={styles.fallback}>
            Este navegador não conseguiu desenhar o gráfico 3D. Os mesmos valores estão na tabela ao lado.
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}
