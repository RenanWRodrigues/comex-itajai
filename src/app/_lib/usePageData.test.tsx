import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePageData } from './usePageData';

type F = { port: string };
const query = (f: F) => `?port=${f.port}`;

/** fetch whose answers the test releases by hand, in any order. */
function manualFetch() {
  const pending: { url: string; resolve: (r: Response) => void }[] = [];
  const fn = vi.fn((url: string, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    pending.push({ url, resolve });
  }));
  vi.stubGlobal('fetch', fn);
  return pending;
}
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('usePageData', () => {
  it('troca de filtro grava a URL, busca e volta a idle com os dados novos', async () => {
    const pending = manualFetch();
    const { result } = renderHook(() => usePageData({ v: 0 }, { port: 'A' }, '/api/x', query, ['port']));
    act(() => result.current.change({ port: 'B' }));
    expect(result.current.status).toBe('loading');
    expect(window.location.search).toBe('?port=B');
    await act(async () => pending[0]!.resolve(json({ v: 2 })));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.data).toEqual({ v: 2 });
  });

  it('três trocas seguidas: só a última vale e o estado não fica preso em loading', async () => {
    const pending = manualFetch();
    const { result } = renderHook(() => usePageData({ v: 0 }, { port: 'A' }, '/api/x', query, ['port']));
    act(() => result.current.change({ port: 'B' }));
    act(() => result.current.change({ port: 'C' }));
    act(() => result.current.change({ port: 'D' }));
    await act(async () => pending[2]!.resolve(json({ v: 'D' })));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.data).toEqual({ v: 'D' });
    expect(result.current.filters).toEqual({ port: 'D' });
  });

  it('resposta atrasada de um pedido cancelado (mesmo 401) não sobrescreve o estado', async () => {
    const pending: ((r: Response) => void)[] = [];
    // This fetch ignores the abort signal, like a response already on its way.
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => pending.push(resolve))));
    const { result } = renderHook(() => usePageData({ v: 0 }, { port: 'A' }, '/api/x', query, ['port']));
    act(() => result.current.change({ port: 'B' }));
    act(() => result.current.change({ port: 'C' }));
    await act(async () => pending[1]!(json({ v: 'C' })));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    await act(async () => pending[0]!(json({ error: 'Faça login' }, 401)));
    expect(result.current.status).toBe('idle');
    expect(result.current.data).toEqual({ v: 'C' });
  });

  it('erro mantém os números anteriores; 401 pede login; retry busca de novo', async () => {
    const pending = manualFetch();
    const { result } = renderHook(() => usePageData({ v: 1 }, { port: 'A' }, '/api/x', query, ['port']));
    act(() => result.current.change({ port: 'B' }));
    await act(async () => pending[0]!.resolve(json({}, 500)));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.data).toEqual({ v: 1 });
    act(() => result.current.retry());
    await act(async () => pending[1]!.resolve(json({}, 401)));
    await waitFor(() => expect(result.current.status).toBe('unauthorized'));
  });
});
