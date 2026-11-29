'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type PageStatus = 'idle' | 'loading' | 'error' | 'unauthorized';

/**
 * Client state of a dashboard page: the Server Component renders `initial`; each filter change writes the URL
 * (history.replaceState, keeping other params such as ?static=1) and fetches `api + query(filters)`. The page keeps
 * showing the previous numbers while loading and on error; a newer request cancels an older one.
 */
export function usePageData<D, F>(initial: D, initialFilters: F, api: string, query: (f: F) => string, filterKeys: readonly string[]) {
  const [data, setData] = useState(initial);
  const [filters, setFilters] = useState(initialFilters);
  const [status, setStatus] = useState<PageStatus>('idle');
  const abort = useRef<AbortController | null>(null);

  const load = useCallback(
    async (f: F) => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      setStatus('loading');
      try {
        const res = await fetch(`${api}${query(f)}`, { signal: ac.signal, headers: { accept: 'application/json' } });
        // A newer request already owns the state: a late answer of this one (even a 401) must not overwrite it.
        if (ac.signal.aborted) return;
        if (res.status === 401) {
          setStatus('unauthorized');
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const next = (await res.json()) as D;
        if (!ac.signal.aborted) {
          setData(next);
          setStatus('idle');
        }
      } catch {
        if (!ac.signal.aborted) setStatus('error');
      }
    },
    [api, query],
  );

  useEffect(() => () => abort.current?.abort(), []);

  const change = (patch: Partial<F>) => {
    const f = { ...filters, ...patch };
    setFilters(f);
    const keep = new URLSearchParams(window.location.search);
    for (const k of filterKeys) keep.delete(k);
    for (const [k, v] of new URLSearchParams(query(f).replace(/^\?/, ''))) keep.set(k, v);
    const q = keep.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}`);
    void load(f);
  };

  return { data, filters, status, change, retry: () => void load(filters) };
}
