import { afterEach, describe, expect, it } from 'vitest';
import { withTestDb } from '@/db/testing';
import { GET as porto } from '../porto/route';
import { GET as alertsCsv } from '../demurrage/alerts.csv/route';
import { resetApiRateLimiter } from './rateLimit';
import { apiRequest } from './testing';

afterEach(() => resetApiRateLimiter());

describe('rate limit por usuário nas rotas da API', () => {
  it('passa do limite → 429 em pt-BR com Retry-After; outro usuário segue livre', async () =>
    withTestDb(async () => {
      resetApiRateLimiter(2);
      expect((await porto(apiRequest('/api/porto'))).status).toBe(200);
      expect((await porto(apiRequest('/api/porto'))).status).toBe(200);
      const res = await porto(apiRequest('/api/porto'));
      expect(res.status).toBe(429);
      expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(((await res.json()) as { error: string }).error).toMatch(/Muitas consultas/);
      expect((await porto(apiRequest('/api/porto', 'admin'))).status).toBe(200);
    }));

  it('o CSV de alertas conta no mesmo limite', async () =>
    withTestDb(async () => {
      resetApiRateLimiter(1);
      expect((await alertsCsv(apiRequest('/api/demurrage/alerts.csv'))).status).toBe(200);
      expect((await alertsCsv(apiRequest('/api/demurrage/alerts.csv'))).status).toBe(429);
    }));

  it('sem sessão continua 401 (não gasta o limite de ninguém)', async () =>
    withTestDb(async () => {
      resetApiRateLimiter(1);
      expect((await porto(new Request('http://localhost/api/porto'))).status).toBe(401);
      expect((await porto(apiRequest('/api/porto'))).status).toBe(200);
    }));
});
