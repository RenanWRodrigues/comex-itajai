import { describe, expect, it } from 'vitest';
import { ApiError } from './http';
import { MAX_PERIOD_DAYS, paramsOf, parseFilters } from './filters';
import { cookieValue, requireUser } from './auth';

const NOW = new Date('2026-11-24T02:00:00Z'); // 23/11 23:00 in São Paulo
const sp = (q: string) => new URLSearchParams(q);
const err = (q: string) => {
  try {
    parseFilters(sp(q), NOW);
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(400);
    return (e as ApiError).message;
  }
  throw new Error('esperava erro');
};

describe('parseFilters', () => {
  it('padrão: últimos 90 dias locais, incluindo hoje em São Paulo', () => {
    expect(parseFilters(sp(''), NOW)).toEqual({ period: '90', filters: { from: '2026-08-26', to: '2026-11-23' } });
    expect(parseFilters(sp('period=30'), NOW).filters).toEqual({ from: '2026-10-25', to: '2026-11-23' });
  });

  it('custom com from/to e demais filtros', () => {
    expect(parseFilters(sp('period=custom&from=2026-01-01&to=2026-03-31&flow=import&carrier=A&terminal=T1&port=BRITJ&route=CNSHA'), NOW)).toEqual({
      period: 'custom',
      filters: { from: '2026-01-01', to: '2026-03-31', flow: 'import', carrier: 'A', terminal: 'T1', port: 'BRITJ', route: 'CNSHA' },
    });
  });

  it('valores vazios contam como ausentes; só a primeira chave repetida vale', () => {
    expect(parseFilters(sp('carrier=&flow=export&flow=import'), NOW).filters).toEqual({ from: '2026-08-26', to: '2026-11-23', flow: 'export' });
    expect(paramsOf(sp('a=1&a=2&b='))).toEqual({ a: '1' });
  });

  it('erros em pt-BR', () => {
    expect(err('period=7')).toMatch(/período/i);
    expect(err('flow=both')).toMatch(/fluxo/i);
    expect(err('period=custom&from=2026-01-01')).toMatch(/custom exige from e to/);
    expect(err('period=custom&from=2026-03-01&to=2026-01-01')).toMatch(/depois do fim/);
    expect(err('period=custom&from=2026-02-30&to=2026-03-01')).toMatch(/não é uma data válida/);
    expect(err('period=custom&from=01/02/2026&to=2026-03-01')).toMatch(/AAAA-MM-DD/);
    expect(err('from=2026-01-01')).toMatch(/só com período custom/);
    expect(err('port=britj')).toMatch(/Porto inválido/);
    expect(err('carrier=a%20b')).toMatch(/Armador inválido/);
  });

  it(`período custom de no máximo ${MAX_PERIOD_DAYS} dias`, () => {
    expect(parseFilters(sp('period=custom&from=2024-01-01&to=2026-12-31'), NOW).filters.from).toBe('2024-01-01');
    expect(err('period=custom&from=2023-01-01&to=2026-12-31')).toMatch(/no máximo/);
  });
});

describe('requireUser (provisório até o prompt 19)', () => {
  const req = (cookie?: string) => new Request('http://x/api/kpis', cookie ? { headers: { cookie } } : {});
  it('lê o cookie de desenvolvimento do cabeçalho', () => {
    expect(requireUser(req('comex_dev_user=viewer'), { NODE_ENV: 'test' })).toEqual({ email: 'viewer@exemplo.dev', role: 'viewer' });
    expect(requireUser(req('a=1; comex_dev_user=admin'), { NODE_ENV: 'test' })?.role).toBe('admin');
  });
  it('sem cookie, valor desconhecido ou em produção → ninguém', () => {
    expect(requireUser(req(), { NODE_ENV: 'test' })).toBeNull();
    expect(requireUser(req('comex_dev_user=root'), { NODE_ENV: 'test' })).toBeNull();
    expect(requireUser(req('comex_dev_user=admin'), { NODE_ENV: 'production' })).toBeNull();
    expect(requireUser(req('comex_dev_user=admin'), { NODE_ENV: 'test', DEV_LOGIN: 'off' })).toBeNull();
  });
  it('cookieValue', () => {
    expect(cookieValue('a=1; b=x%20y', 'b')).toBe('x y');
    expect(cookieValue('ab=1', 'a')).toBeUndefined();
    expect(cookieValue(null, 'a')).toBeUndefined();
  });
});
