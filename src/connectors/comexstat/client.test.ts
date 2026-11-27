import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import fixture from '../../../tests/fixtures/comexstat/general-import-itajai.json';
import { assertQuery, createComexStat, filterValues, lastUpdate, queryCities, queryGeneral, type Query } from './client';
import details from '../../../tests/fixtures/comexstat/details.json';
import metrics from '../../../tests/fixtures/comexstat/metrics.json';
import filtersState from '../../../tests/fixtures/comexstat/filters-state.json';
import { SchemaError, TimeoutError } from '@/lib/http/errors';

const URL = 'https://api-comexstat.mdic.gov.br/general';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

const params: Query = {
  flow: 'import',
  monthDetail: true,
  period: { from: '2026-09', to: '2026-10' },
  filters: [{ filter: 'urf', values: ['0927800'] }],
  details: ['country'],
  metrics: ['metricFOB', 'metricKG'],
};

describe('comexstat client', () => {
  it('devolve dados validados quando a API responde 200 e envia o corpo e o idioma', async () => {
    let seen: { body: unknown; lang: string | null } | null = null;
    server.use(
      http.post(URL, async ({ request }) => {
        seen = { body: await request.json(), lang: new globalThis.URL(request.url).searchParams.get('language') };
        return HttpResponse.json(fixture);
      }),
    );
    const out = await createComexStat().queryGeneral(params);
    expect(out.data.list.length).toBe(fixture.data.list.length);
    expect(seen).toEqual({ body: params, lang: 'pt' });
  });

  it('espera 10 s e tenta de novo quando recebe 429', async () => {
    vi.useFakeTimers();
    let calls = 0;
    server.use(http.post(URL, () => (++calls === 1 ? new HttpResponse(null, { status: 429 }) : HttpResponse.json(fixture))));
    const p = createComexStat({ random: () => 0 }).queryGeneral(params);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(2);
    await expect(p).resolves.toBeDefined();
    expect(calls).toBe(2);
  });

  it('tenta de novo em 503 até 5 vezes e então desiste', async () => {
    let calls = 0;
    server.use(http.post(URL, () => (calls++, new HttpResponse(null, { status: 503 }))));
    const api = createComexStat({ sleep: async () => undefined });
    await expect(api.queryGeneral(params)).rejects.toMatchObject({ status: 503, attempts: 6 });
    expect(calls).toBe(6);
  });

  it('falha com erro claro quando o formato muda', async () => {
    server.use(http.post(URL, () => HttpResponse.json({ inesperado: true })));
    await expect(createComexStat().queryGeneral(params)).rejects.toThrow(/schema/i);
    await expect(createComexStat().queryGeneral(params)).rejects.toBeInstanceOf(SchemaError);
  });

  it('timeout de 120 s nas consultas pesadas', async () => {
    vi.useFakeTimers();
    server.use(
      http.post(URL, async () => {
        await delay(200_000);
        return HttpResponse.json(fixture);
      }),
    );
    const p = createComexStat({ sleep: async () => undefined }).queryGeneral(params);
    const assertion = expect(p).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(6 * 121_000);
    await assertion;
  });

  it('lastUpdate e tabelas auxiliares', async () => {
    server.use(
      http.get('https://api-comexstat.mdic.gov.br/general/dates/updated', () =>
        HttpResponse.json({ data: { updated: '2026-11-06', year: '2026', monthNumber: '9' } }),
      ),
      http.get('https://api-comexstat.mdic.gov.br/tables/countries/:id', ({ params: p }) =>
        HttpResponse.json({ data: { id: p.id, country: 'China', coPaisIsoa3: 'CHN' } }),
      ),
    );
    const api = createComexStat();
    await expect(api.lastUpdate()).resolves.toEqual({ ym: '2026-09', updated: '2026-11-06' });
    await expect(api.country('160')).resolves.toMatchObject({ id: '160', coPaisIsoa3: 'CHN' });
  });
});

describe('atalhos do cliente padrão e descoberta', () => {
  const BASE = 'https://api-comexstat.mdic.gov.br';
  it('queryGeneral, queryCities, lastUpdate e filterValues usam a API padrão', async () => {
    server.use(
      http.post(`${BASE}/general`, () => HttpResponse.json(fixture)),
      http.post(`${BASE}/cities`, () => HttpResponse.json({ data: { list: [] } })),
      http.get(`${BASE}/general/dates/updated`, () => HttpResponse.json({ data: { updated: '2026-11-06', year: 2026, monthNumber: 10 } })),
      http.get(`${BASE}/general/filters/state`, () => HttpResponse.json(filtersState)),
    );
    await expect(queryGeneral(params)).resolves.toMatchObject({ data: { list: expect.any(Array) } });
    await expect(queryCities(params)).resolves.toEqual({ data: { list: [] } });
    await expect(lastUpdate()).resolves.toBe('2026-10');
    expect((await filterValues('state')).find((s) => s.text === 'Santa Catarina')!.id).toBe('44');
  });
  it('details e metrics da descoberta', async () => {
    server.use(
      http.get(`${BASE}/general/details`, () => HttpResponse.json(details)),
      http.get(`${BASE}/general/metrics`, () => HttpResponse.json(metrics)),
    );
    const api = createComexStat();
    expect((await api.details()).data.list.map((d) => d.filter)).toContain('heading');
    expect((await api.metrics()).data.list.map((m) => m.id)).toContain('metricCIF');
  });
});

describe('assertQuery', () => {
  it('recusa período entre anos (a API devolve vazio) e formatos inválidos', () => {
    expect(() => assertQuery({ ...params, period: { from: '2025-11', to: '2026-10' } })).toThrow(/entre anos/);
    expect(() => assertQuery({ ...params, period: { from: '2026-1', to: '2026-10' } })).toThrow(/Período inválido/);
    expect(() => assertQuery({ ...params, period: { from: '2026-10', to: '2026-09' } })).toThrow(/invertido/);
    expect(() => assertQuery(params)).not.toThrow();
  });
  it('a consulta inválida nem chega à rede', async () => {
    await expect(createComexStat().queryCities({ ...params, period: { from: '2025-12', to: '2026-01' } })).rejects.toThrow(/entre anos/);
  });
});
