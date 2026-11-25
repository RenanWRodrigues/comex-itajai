// src/connectors/__SOURCE__/client.test.ts
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import fixture from '../../../tests/fixtures/__SOURCE__/__case__.json';
import { fetch__Thing__ } from './client';

const URL = '__BASE_URL____PATH__';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => { server.resetHandlers(); vi.useRealTimers(); });
afterAll(() => server.close());

describe('__SOURCE__ client', () => {
  it('devolve dados validados quando a API responde 200', async () => {
    server.use(http.post(URL, () => HttpResponse.json(fixture)));
    const out = await fetch__Thing__(__params__);
    expect(out).toBeDefined();
  });

  it('espera e tenta de novo quando recebe 429', async () => {
    vi.useFakeTimers();
    let calls = 0;
    server.use(http.post(URL, () => (++calls === 1 ? new HttpResponse(null, { status: 429 }) : HttpResponse.json(fixture))));
    const p = fetch__Thing__(__params__);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(p).resolves.toBeDefined();
    expect(calls).toBe(2);
  });

  it('falha com erro claro quando o formato muda', async () => {
    server.use(http.post(URL, () => HttpResponse.json({ inesperado: true })));
    await expect(fetch__Thing__(__params__)).rejects.toThrow(/schema/i);
  });
});
