import { afterEach, describe, expect, it, vi } from 'vitest';
import { register } from '@/instrumentation';

afterEach(() => vi.unstubAllEnvs());

describe('instrumentation.register', () => {
  it('servidor Node em produção sem variáveis não sobe', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DATABASE_URL', '');
    await expect(register()).rejects.toThrow(/DATABASE_URL/);
  });

  it('em desenvolvimento sobe sem configuração', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('NODE_ENV', 'development');
    await expect(register()).resolves.toBeUndefined();
  });

  it('durante o `next build` não valida (o CI compila sem segredos; na Vercel quem valida é o vercel-build)', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    await expect(register()).resolves.toBeUndefined();
  });

  it('no Edge (middleware) não valida nada', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    vi.stubEnv('NODE_ENV', 'production');
    await expect(register()).resolves.toBeUndefined();
  });
});
