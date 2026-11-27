import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import { z } from 'zod';
import { createLogger } from '../log';
import { backoffMs, buildUrl, createClient, retryAfterMs, USER_AGENT, type RetryOpts } from './client';
import { HttpError, NetworkError, SchemaError, TimeoutError } from './errors';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());
const c = () => createClient({ baseUrl: 'https://api.test', timeoutMs: 1000, retry: { max: 3, minDelayMs: 10_000, on: [429, 503] } });

describe('http client', () => {
  it('respeita Retry-After em 429', async () => {
    vi.useFakeTimers();
    let n = 0;
    server.use(
      http.get('https://api.test/x', () =>
        ++n === 1 ? new HttpResponse(null, { status: 429, headers: { 'Retry-After': '12' } }) : HttpResponse.json({ ok: 1 }),
      ),
    );
    const p = c().get('/x');
    await vi.advanceTimersByTimeAsync(11_999);
    expect(n).toBe(1);
    await vi.advanceTimersByTimeAsync(2);
    await expect(p).resolves.toEqual({ ok: 1 });
  });
  it('desiste após o máximo de tentativas', async () => {
    vi.useFakeTimers();
    server.use(http.get('https://api.test/x', () => new HttpResponse(null, { status: 503 })));
    const p = c().get('/x');
    const assertion = expect(p).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(200_000);
    await assertion;
  });
  it('não tenta de novo em 400', async () => {
    let n = 0;
    server.use(
      http.get('https://api.test/x', () => {
        n++;
        return new HttpResponse('bad', { status: 400 });
      }),
    );
    await expect(c().get('/x')).rejects.toMatchObject({ status: 400 });
    expect(n).toBe(1);
  });
  it('estoura timeout', async () => {
    server.use(
      http.get('https://api.test/x', async () => {
        await delay(2000);
        return HttpResponse.json({});
      }),
    );
    await expect(c().get('/x')).rejects.toThrow(/timeout/i);
  });
});

describe('novas tentativas', () => {
  /** Client with an instant sleep that records every wait. */
  const recording = (retry: RetryOpts, extra: Partial<Parameters<typeof createClient>[0]> = {}) => {
    const waits: number[] = [];
    const client = createClient({
      baseUrl: 'https://api.test',
      timeoutMs: 200,
      retry,
      sleep: async (ms) => void waits.push(ms),
      random: () => 0.5,
      ...extra,
    });
    return { client, waits };
  };

  it('faz 1 + max tentativas com backoff exponencial, nunca abaixo do mínimo, e informa quantas foram', async () => {
    let n = 0;
    server.use(http.get('https://api.test/x', () => (n++, new HttpResponse('ocupado', { status: 503 }))));
    const { client, waits } = recording({ max: 3, minDelayMs: 10_000, on: [503] });
    const err = (await client.get('/x').catch((e) => e)) as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 503, body: 'ocupado', attempts: 4 });
    expect(err.message).toBe('HTTP 503 em https://api.test/x após 4 tentativa(s)');
    expect(n).toBe(4);
    expect(waits).toEqual([11_250, 22_500, 45_000]); // base·2^(n−1) + 12,5% jitter (random = 0,5)
  });

  it('Retry-After em data HTTP espera até aquela hora, sem jitter', async () => {
    const now = Date.parse('2026-11-24T15:00:00Z');
    let n = 0;
    server.use(
      http.get('https://api.test/x', () =>
        ++n === 1
          ? new HttpResponse(null, { status: 429, headers: { 'Retry-After': 'Tue, 24 Nov 2026 15:00:30 GMT' } })
          : HttpResponse.json([1]),
      ),
    );
    const { client, waits } = recording({ max: 2, minDelayMs: 10_000, on: [429] }, { now: () => now });
    await expect(client.get('/x')).resolves.toEqual([1]);
    expect(waits).toEqual([30_000]);
  });

  it('tenta de novo em timeout e erro de rede só quando pedido', async () => {
    let n = 0;
    server.use(
      http.get('https://api.test/slow', async () => {
        if (++n === 1) await delay(1000);
        return HttpResponse.json({ ok: true });
      }),
      http.get('https://api.test/down', () => HttpResponse.error()),
    );
    const on = recording({ max: 1, minDelayMs: 5, on: ['timeout', 'network'] });
    await expect(on.client.get('/slow')).resolves.toEqual({ ok: true });
    const down = (await on.client.get('/down').catch((e) => e)) as NetworkError;
    expect(down).toBeInstanceOf(NetworkError);
    expect(down.attempts).toBe(2);
    const off = recording({ max: 3, minDelayMs: 5, on: [503] });
    await expect(off.client.get('/down')).rejects.toBeInstanceOf(NetworkError);
    expect(off.waits).toEqual([]);
    n = 0;
    await expect(off.client.get('/slow')).rejects.toBeInstanceOf(TimeoutError);
  });

  it('sem configuração de retry falha na primeira resposta ruim', async () => {
    server.use(http.get('https://api.test/x', () => new HttpResponse(null, { status: 503 })));
    await expect(createClient({ baseUrl: 'https://api.test', timeoutMs: 500 }).get('/x')).rejects.toMatchObject({ attempts: 1 });
  });

  it('respeita o limite de taxa entre as requisições', async () => {
    let t = 0;
    server.use(http.get('https://api.test/x', () => HttpResponse.json(1)));
    const waits: number[] = [];
    const lines: string[] = [];
    const client = createClient({
      baseUrl: 'https://api.test',
      timeoutMs: 500,
      rateLimit: { requestsPerMinute: 2 },
      log: createLogger({ level: 'info', sink: (l) => lines.push(l) }),
      now: () => t,
      sleep: async (ms) => {
        waits.push(ms);
        t += ms;
      },
    });
    await client.get('/x');
    await client.get('/x');
    await client.get('/x'); // third in the same minute waits for a token (30 s)
    expect(waits).toEqual([30_000]);
    expect(lines.map((l) => JSON.parse(l))).toEqual([expect.objectContaining({ msg: 'http.ratelimit', wait_ms: 30_000, url: 'https://api.test/x' })]);
  });
});

describe('respostas', () => {
  const plain = () => createClient({ baseUrl: 'https://api.test/v1/', timeoutMs: 500, headers: { 'x-fixo': '1' } });

  it('monta a URL com base, caminho e query e envia JSON com os headers certos', async () => {
    let seen: { url: string; headers: Record<string, string>; body: unknown } | null = null;
    server.use(
      http.post('https://api.test/v1/general', async ({ request }) => {
        seen = { url: request.url, headers: Object.fromEntries(request.headers.entries()), body: await request.json() };
        return HttpResponse.json({ data: [] });
      }),
    );
    await plain().post('/general', { json: { flow: 'import' }, query: { lang: 'pt', vazio: undefined, n: 2 }, headers: { 'x-extra': 'y' } });
    expect(seen!.url).toBe('https://api.test/v1/general?lang=pt&n=2');
    expect(seen!.body).toEqual({ flow: 'import' });
    expect(seen!.headers).toMatchObject({ 'content-type': 'application/json', 'user-agent': USER_AGENT, 'x-fixo': '1', 'x-extra': 'y' });
  });

  it('valida com o schema e explica a divergência', async () => {
    server.use(http.get('https://api.test/v1/x', () => HttpResponse.json({ value: 'não é lista' })));
    const schema = z.object({ value: z.array(z.number()) });
    const err = (await plain().get('/x', { schema }).catch((e) => e)) as SchemaError;
    expect(err).toBeInstanceOf(SchemaError);
    expect(err.message).toMatch(/fora do schema esperado: value:/);
    expect(err.issues[0]!.path).toBe('value');
    server.use(http.get('https://api.test/v1/ok', () => HttpResponse.json({ value: [1, 2] })));
    await expect(plain().get('/ok', { schema })).resolves.toEqual({ value: [1, 2] });
  });

  it('trata texto, 204, JSON vazio e JSON inválido', async () => {
    server.use(
      http.get('https://api.test/v1/txt', () => HttpResponse.text('a;b')),
      http.get('https://api.test/v1/none', () => new HttpResponse(null, { status: 204 })),
      http.get('https://api.test/v1/empty', () => new HttpResponse('', { headers: { 'content-type': 'application/json' } })),
      http.get('https://api.test/v1/bad', () => new HttpResponse('{oops', { headers: { 'content-type': 'application/json' } })),
    );
    await expect(plain().get('/txt')).resolves.toBe('a;b');
    await expect(plain().get('/none')).resolves.toBeUndefined();
    await expect(plain().get('/empty')).resolves.toBeUndefined();
    await expect(plain().get('/bad')).rejects.toMatchObject({ body: expect.stringMatching(/JSON inválido/) });
  });

  it('request devolve status e headers de resposta (Set-Token do Portal Único)', async () => {
    server.use(
      http.post('https://api.test/v1/autenticar', () =>
        HttpResponse.json({}, { headers: { 'Set-Token': 'tok', 'X-CSRF-Token': 'csrf' } }),
      ),
    );
    const r = await plain().request('POST', '/autenticar');
    expect(r.status).toBe(200);
    expect(r.headers.get('set-token')).toBe('tok');
  });

  it('download entrega o corpo em stream', async () => {
    server.use(http.get('https://api.test/v1/arquivo.zip', () => new HttpResponse(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'application/zip' } })));
    const { stream, headers } = await plain().download('/arquivo.zip');
    expect(headers.get('content-type')).toBe('application/zip');
    expect(Array.from(new Uint8Array(await new Response(stream).arrayBuffer()))).toEqual([1, 2, 3]);
  });

  it('download sem corpo é erro', async () => {
    const client = createClient({ baseUrl: 'https://x.test', timeoutMs: 100, fetch: async () => new Response(null, { status: 200 }) });
    await expect(client.download('/z')).rejects.toBeInstanceOf(HttpError);
  });

  it('passa o agent (mTLS) ao fetch como dispatcher', async () => {
    const agent = { tipo: 'mtls' };
    let init: RequestInit & { dispatcher?: unknown } = {};
    const client = createClient({
      baseUrl: 'https://x.test',
      timeoutMs: 100,
      agent,
      fetch: async (_u, i) => {
        init = i as typeof init;
        return Response.json({});
      },
    });
    await client.get('/a');
    expect(init.dispatcher).toBe(agent);
  });

  it('cancelamento pelo chamador não vira timeout nem nova tentativa', async () => {
    server.use(
      http.get('https://api.test/v1/x', async () => {
        await delay(1000);
        return HttpResponse.json({});
      }),
    );
    const ac = new AbortController();
    const client = createClient({ baseUrl: 'https://api.test/v1', timeoutMs: 5000, retry: { max: 3, minDelayMs: 1, on: ['timeout', 'network'] } });
    const p = client.get('/x', { signal: ac.signal });
    setTimeout(() => ac.abort(), 20);
    await expect(p).rejects.not.toBeInstanceOf(TimeoutError);
  });
});

describe('logs do cliente', () => {
  it('registram método, URL sem query, status e tentativa, nunca headers', async () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'debug', sink: (l) => lines.push(l), now: () => new Date('2026-11-24T12:00:00Z') });
    let n = 0;
    server.use(http.get('https://api.test/x', () => (++n === 1 ? new HttpResponse(null, { status: 503 }) : HttpResponse.json({}))));
    const client = createClient({
      baseUrl: 'https://api.test',
      timeoutMs: 500,
      retry: { max: 1, minDelayMs: 1, on: [503] },
      headers: { Authorization: 'Bearer segredo', 'X-CSRF-Token': 'csrf-segredo' },
      sleep: async () => undefined,
      log,
      now: () => 0,
    });
    await client.get('/x', { query: { cnpj: '12345678000190' } });
    const all = lines.join('\n');
    expect(all).not.toMatch(/segredo|12345678000190|cnpj=/);
    expect(lines.map((l) => JSON.parse(l))).toMatchInlineSnapshot(`
      [
        {
          "attempt": 1,
          "component": "http",
          "level": "debug",
          "method": "GET",
          "ms": 0,
          "msg": "http",
          "status": 503,
          "ts": "2026-11-24T12:00:00.000Z",
          "url": "https://api.test/x",
        },
        {
          "attempt": 1,
          "component": "http",
          "level": "warn",
          "method": "GET",
          "msg": "http.retry",
          "retry_after": false,
          "status": 503,
          "ts": "2026-11-24T12:00:00.000Z",
          "url": "https://api.test/x",
          "wait_ms": 1,
        },
        {
          "attempt": 2,
          "component": "http",
          "level": "debug",
          "method": "GET",
          "ms": 0,
          "msg": "http",
          "status": 200,
          "ts": "2026-11-24T12:00:00.000Z",
          "url": "https://api.test/x",
        },
      ]
    `);
  });
});

describe('auxiliares', () => {
  it('Retry-After inválido ou ausente é ignorado; data no passado vira zero', () => {
    expect(retryAfterMs(null, 0)).toBeNull();
    expect(retryAfterMs('amanhã', 0)).toBeNull();
    expect(retryAfterMs('1.5', 0)).toBe(1500);
    expect(retryAfterMs('Tue, 24 Nov 2026 15:00:00 GMT', Date.parse('2026-11-24T16:00:00Z'))).toBe(0);
  });
  it('backoff tem teto e jitter de até 25%', () => {
    const r = { max: 9, minDelayMs: 10_000, maxDelayMs: 60_000, on: [] };
    expect(backoffMs(1, r, () => 0)).toBe(10_000);
    expect(backoffMs(10, r, () => 0)).toBe(60_000);
    expect(backoffMs(10, r, () => 1)).toBe(75_000);
  });
  it('aceita URL absoluta no caminho', () => {
    expect(buildUrl('https://a.test/base', 'https://b.test/x?y=1')).toBe('https://b.test/x?y=1');
    expect(buildUrl('https://a.test/base', 'x')).toBe('https://a.test/base/x');
  });
});
