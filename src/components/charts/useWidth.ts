'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Real width of the chart's box via ResizeObserver (prompt 14). Until measured (server render, jsdom without
 * ResizeObserver) it is `fallback`, so the markup is stable and the chart redraws once at its true size.
 */
export function useWidth<T extends HTMLElement>(fallback = 640) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
