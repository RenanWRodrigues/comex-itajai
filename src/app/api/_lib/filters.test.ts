import { describe, expect, it } from 'vitest';
import { ApiError } from './http';
import { MAX_PERIOD_DAYS, paramsOf, parseFilters } from './filters';
import type { Db } from '@/db/client';
import { sessionsRepo } from '@/db/repos/sessions';
import { TEST_SESSIONS, withTestDb } from '@/db/testing';
import { requireUser } from './auth';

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

describe('requireUser (sessão do Auth.js no banco)', () => {
  const req = (cookie?: string) => new Request('http://x/api/kpis', cookie ? { headers: { cookie } } : {});
  it('sessão válida devolve o usuário com o papel; expirada, desconhecida ou sem cookie → ninguém', async () =>
    withTestDb(async (db) => {
      const get = () => Promise.resolve(db as unknown as Db);
      expect(await requireUser(req(`authjs.session-token=${TEST_SESSIONS.viewer}`), get)).toMatchObject({ email: 'viewer@exemplo.dev', role: 'viewer' });
      expect((await requireUser(req(`a=1; authjs.session-token=${TEST_SESSIONS.admin}`), get))?.role).toBe('admin');
      expect(await requireUser(req('authjs.session-token=nao-existe'), get)).toBeNull();
      expect(await requireUser(req(), get)).toBeNull();
      const { token } = await sessionsRepo(db as unknown as Db).createSession('velho@exemplo.dev', 'viewer', 1, new Date('2020-01-01T00:00:00Z'));
      expect(await requireUser(req(`authjs.session-token=${token}`), get)).toBeNull();
    }));
  it('sem cookie nem consulta o banco', async () => {
    const never = () => Promise.reject(new Error('não devia consultar'));
    expect(await requireUser(req('outro=1'), never)).toBeNull();
  });
});
