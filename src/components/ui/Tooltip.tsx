import type { ReactNode } from 'react';
import styles from './Tooltip.module.css';

type Size = { w: number; h: number };

const OFFSET = 12;

/**
 * Where to put a tooltip of `size` near the pointer (x, y) so it stays inside `bounds`:
 * right/below the pointer by default, flipped left/above when it would overflow, then clamped to the edges.
 */
export function placeTooltip(x: number, y: number, size: Size, bounds: Size): { left: number; top: number } {
  let left = x + OFFSET;
  let top = y + OFFSET;
  if (left + size.w > bounds.w) left = x - OFFSET - size.w;
  if (top + size.h > bounds.h) top = y - OFFSET - size.h;
  left = Math.min(Math.max(0, left), Math.max(0, bounds.w - size.w));
  top = Math.min(Math.max(0, top), Math.max(0, bounds.h - size.h));
  return { left, top };
}

type Props = { open: boolean; left: number; top: number; children: ReactNode };

/** Positioned tooltip box; compute left/top with placeTooltip. The same values must exist in a table nearby. */
export function Tooltip({ open, left, top, children }: Props) {
  if (!open) return null;
  return (
    <div role="tooltip" className={styles.tip} style={{ left, top }}>
      {children}
    </div>
  );
}
