import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import versoes from '../../../tests/fixtures/siscomex/duimp-versoes.json';
import dados from '../../../tests/fixtures/siscomex/duimp-dados-gerais.json';
import { createLogger } from '@/lib/log';
import { HttpError } from '@/lib/http/errors';
import { AUTH_PATH, createSiscomexClient } from './client';
import { SiscomexAuthError } from './auth';
import { duimpPortal, DUIMP_BASE } from './endpoints';
import { DuimpConsulta, VersaoVigente } from './schema';

const BASE = 'https://val.portalunico.siscomex.gov.br';
const NUM = '26BR90000000013';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

/** Portal double: counts authentications, hands out numbered tokens, answers DUIMP queries via `query`. */
function portal(query: (token: string | null, n: number) => Response) {
  const state = { auths: 0, queries: 0, roleTypes: [] as (string | null)[], csrfs: [] as (string | null)[] };
  server.use(
    http.post(`${BASE}${AUTH_PATH}`, ({ request }) => {
      state.auths++;
      state.roleTypes.push(request.headers.get('role-type'));
      return new HttpResponse(null, { status: 200, headers: { 'Set-Token': `tok-${state.auths}`, 'X-CSRF-Token': `csrf-${state.auths}` } });
    }),
    http.get(`${BASE}${DUIMP_BASE}/:numero/:versao`, ({ request }) => {
      state.queries++;
      state.csrfs.push(request.headers.get('x-csrf-token'));
      return query(request.headers.get('authorization'), state.queries);
    }),
  );
  return state;
}

/** Instant clock + sleep that moves it, so the 60 s gate does not slow the tests. */
const clock = () => {
  let t = 1_000_000;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
};

describe('contrato (fixtures sintéticas do Swagger)', () => {
  it('as fixtures passam nos schemas', () => {
    expect(VersaoVigente.parse(versoes).versao).toBe('2');
    expect(DuimpConsulta.parse(dados).resultadoAnaliseRisco?.canalConsolidado).toBe('VERDE');
  });
});

describe('siscomex client', () => {
  it('envia Role-Type na autenticação e Authorization + X-CSRF-Token nas consultas', async () => {
    const st = portal((auth) => (auth === 'tok-1' ? HttpResponse.json(dados) : new HttpResponse(null, { status: 401 })));
    const c = createSiscomexClient({ baseUrl: BASE, roleType: 'IMPEXP', maxRpm: 600, ...clock() });
    await expect(duimpPortal(c).dadosGerais(NUM, '2')).resolves.toMatchObject({ identificacao: { numero: NUM } });
    expect(st).toMatchObject({ auths: 1, roleTypes: ['IMPEXP'], csrfs: ['csrf-1'] });
  });

  it('reautentica uma vez após 401 e repete a consulta', async () => {
    const st = portal((auth, n) => (n === 1 ? new HttpResponse(null, { status: 401 }) : auth === 'tok-2' ? HttpResponse.json(dados) : new HttpResponse(null, { status: 401 })));
    const c = createSiscomexClient({ baseUrl: BASE, roleType: 'IMPEXP', maxRpm: 600, ...clock() });
    await expect(duimpPortal(c).dadosGerais(NUM, '2')).resolves.toBeDefined();
    expect(st.auths).toBe(2);
    expect(st.queries).toBe(2);
  });

  it('aborta após segundo 401 e registra erro mascarado', async () => {
    const lines: string[] = [];
    const st = portal(() => new HttpResponse(null, { status: 401 }));
    const c = createSiscomexClient({
      baseUrl: BASE,
      roleType: 'IMPEXP',
      maxRpm: 600,
      ...clock(),
      log: createLogger({ level: 'debug', sink: (l) => lines.push(l) }),
    });
    const err = (await duimpPortal(c).dadosGerais(NUM, '2').catch((e) => e)) as Error;
    expect(err).toBeInstanceOf(SiscomexAuthError);
    expect(err.message).toBe('Portal Único recusou a sessão duas vezes (HTTP 401); ingestão interrompida.');
    expect(st).toMatchObject({ auths: 2, queries: 2 });
    const all = lines.join('\n');
    expect(all).toContain('siscomex.session.denied');
    expect(all).not.toMatch(/tok-\d|csrf-\d|26BR9000000001/);
  });

  it('403 também reautentica; 404 não (é dado, não sessão)', async () => {
    const st = portal((_, n) => (n === 1 ? new HttpResponse(null, { status: 403 }) : new HttpResponse(null, { status: 404 })));
    const c = createSiscomexClient({ baseUrl: BASE, roleType: 'IMPEXP', maxRpm: 600, ...clock() });
    await expect(duimpPortal(c).dadosGerais(NUM, '2')).rejects.toMatchObject({ status: 404 });
    expect(st).toMatchObject({ auths: 2, queries: 2 });
    await expect(duimpPortal(c).dadosGerais(NUM, '2')).rejects.toBeInstanceOf(HttpError);
    expect(st.auths).toBe(2); // the session is still valid
  });

  it('respeita SISCOMEX_MAX_RPM', async () => {
    vi.useFakeTimers();
    const t0 = Date.now();
    portal(() => HttpResponse.json(dados));
    const c = createSiscomexClient({ baseUrl: BASE, roleType: 'IMPEXP', maxRpm: 4 });
    const api = duimpPortal(c);
    const all = Promise.all(Array.from({ length: 10 }, () => api.dadosGerais(NUM, '2')));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await all;
    // 10 queries at 4/min, evenly spaced (15 s): the last one starts ≥ 135 s after the first.
    expect(Date.now() - t0).toBeGreaterThanOrEqual(2 * 60_000);
  });

  it('fila serial: uma consulta por vez, na ordem de chegada', async () => {
    let inFlight = 0;
    let max = 0;
    const order: number[] = [];
    server.use(
      http.post(`${BASE}${AUTH_PATH}`, () => new HttpResponse(null, { headers: { 'Set-Token': 't', 'X-CSRF-Token': 'c' } })),
      http.get(`${BASE}${DUIMP_BASE}/:numero/versoes`, async ({ params }) => {
        inFlight++;
        max = Math.max(max, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        order.push(Number(String(params.numero).slice(-1)));
        inFlight--;
        return HttpResponse.json({ ...versoes, numero: params.numero });
      }),
    );
    const api = duimpPortal(createSiscomexClient({ baseUrl: BASE, roleType: 'IMPEXP', maxRpm: 6000, ...clock() }));
    await Promise.all([1, 2, 3, 4].map((i) => api.versaoVigente(`26BR900000000${i}`)));
    expect(max).toBe(1);
    expect(order).toEqual([1, 2, 3, 4]);
  });

  it('autenticação recusada não é repetida automaticamente', async () => {
    let auths = 0;
    server.use(http.post(`${BASE}${AUTH_PATH}`, () => (auths++, new HttpResponse(null, { status: 503 }))));
    const c = createSiscomexClient({ baseUrl: BASE, roleType: 'IMPEXP', maxRpm: 600, ...clock() });
    await expect(duimpPortal(c).versaoVigente(NUM)).rejects.toThrow(/recusou a autenticação \(HTTP 503\)/);
    expect(auths).toBe(1);
  });
});
