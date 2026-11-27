import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import usd from '../../../tests/fixtures/bcb/ptax-usd.json';
import eur from '../../../tests/fixtures/bcb/ptax-eur.json';
import sgs from '../../../tests/fixtures/bcb/sgs-1.json';
import { createBcb, OLINDA_BASE_URL, SGS_BASE_URL } from './client';
import { PtaxResponse, SgsResponse } from './schema';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
const api = () => createBcb({ sleep: async () => undefined, requestsPerMinute: 1e6 });

describe('contrato (fixtures gravadas)', () => {
  it('PTAX do dólar, do euro e série do SGS continuam no formato esperado', () => {
    expect(PtaxResponse.safeParse(usd).success).toBe(true);
    expect(PtaxResponse.safeParse(eur).success).toBe(true);
    expect(SgsResponse.safeParse(sgs).success).toBe(true);
  });
});

describe('bcb client', () => {
  it('PTAX do dólar com as datas no formato do Olinda', async () => {
    let url: URL | null = null;
    server.use(
      http.get(`${OLINDA_BASE_URL}/:fn`, ({ request }) => {
        url = new URL(request.url);
        return HttpResponse.json(usd);
      }),
    );
    const rates = await api().ptax('USD', '2026-11-19', '2026-11-24');
    expect(rates.map((r) => r.date)).toEqual(['2026-11-19', '2026-11-23', '2026-11-24']);
    expect(decodeURIComponent(url!.pathname)).toMatch(/CotacaoDolarPeriodo\(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao\)$/);
    expect(url!.searchParams.get('@dataInicial')).toBe("'11-19-2026'");
    expect(url!.searchParams.get('@dataFinalCotacao')).toBe("'11-24-2026'");
    expect(url!.searchParams.get('$format')).toBe('json');
  });

  it('PTAX do euro pela consulta por moeda, com o fechamento de cada dia', async () => {
    let moeda: string | null = null;
    server.use(
      http.get(`${OLINDA_BASE_URL}/:fn`, ({ request }) => {
        moeda = new URL(request.url).searchParams.get('@moeda');
        return HttpResponse.json(eur);
      }),
    );
    const rates = await api().ptax('EUR', '2026-11-23', '2026-11-24');
    expect(moeda).toBe("'EUR'");
    expect(rates[0]).toMatchObject({ date: '2026-11-23', sell: 6.5076, currency: 'EUR' });
  });

  it('erro 500 é tentado de novo', async () => {
    let n = 0;
    server.use(http.get(`${SGS_BASE_URL}/:serie/dados`, () => (++n < 3 ? new HttpResponse('falha', { status: 500 }) : HttpResponse.json(sgs))));
    await expect(api().fetchSeries(1, '2026-11-19', '2026-11-24')).resolves.toHaveLength(3);
    expect(n).toBe(3);
  });

  it('série longa vira várias consultas de até 10 anos', async () => {
    const ranges: string[] = [];
    server.use(
      http.get(`${SGS_BASE_URL}/:serie/dados`, ({ request }) => {
        const u = new URL(request.url);
        ranges.push(`${u.searchParams.get('dataInicial')}-${u.searchParams.get('dataFinal')}`);
        return HttpResponse.json([]);
      }),
    );
    await api().fetchSeries(1, '2000-01-01', '2026-11-24');
    expect(ranges).toEqual(['01/01/2000-31/12/2009', '01/01/2010-31/12/2019', '01/01/2020-24/11/2026']);
  });

  it('/ultimos/N com N ≤ 20', async () => {
    server.use(http.get(`${SGS_BASE_URL}/bcdata.sgs.1/dados/ultimos/3`, () => HttpResponse.json(sgs)));
    await expect(api().lastValues(1, 3)).resolves.toHaveLength(3);
    await expect(api().lastValues(1, 50)).rejects.toThrow(/no máximo 20/);
  });

  it('resposta fora do formato vira SchemaError', async () => {
    server.use(http.get(`${OLINDA_BASE_URL}/:fn`, () => HttpResponse.json({ value: [{ cotacaoVenda: '5,8' }] })));
    await expect(api().ptax('USD', '2026-11-19', '2026-11-24')).rejects.toThrow(/schema/i);
  });
});
