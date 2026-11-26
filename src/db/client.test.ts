import { describe, expect, it } from 'vitest';
import { createDb, DEFAULT_DEV_URL, isPglite, pgliteDataDir, resolveDatabaseUrl } from './client';
import { runMigrations } from './migrate';

describe('client', () => {
  it('usa DATABASE_URL quando definida e PGlite local no desenvolvimento', () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: ' postgres://u@h/db ' })).toBe('postgres://u@h/db');
    expect(resolveDatabaseUrl({})).toBe(DEFAULT_DEV_URL);
    expect(resolveDatabaseUrl({ NODE_ENV: 'development', DATABASE_URL: '' })).toBe(DEFAULT_DEV_URL);
  });
  it('em produção exige DATABASE_URL', () => {
    expect(() => resolveDatabaseUrl({ NODE_ENV: 'production' })).toThrow(/produção/);
  });
  it('entende pglite:// em memória ou em pasta', () => {
    expect(isPglite('pglite://memory')).toBe(true);
    expect(isPglite('postgres://x')).toBe(false);
    expect(pgliteDataDir('pglite://memory')).toBeUndefined();
    expect(pgliteDataDir('pglite://')).toBeUndefined();
    expect(pgliteDataDir('pglite://./.data/dev')).toBe('./.data/dev');
  });
  it('recusa esquema desconhecido sem mostrar a URL', () => {
    expect(() => createDb('mysql://user:segredo@h/db')).toThrow(/^DATABASE_URL deve começar/);
    try {
      createDb('mysql://user:segredo@h/db');
    } catch (e) {
      expect((e as Error).message).not.toContain('segredo');
    }
  });
  it('cria e migra um PGlite em memória e fecha', async () => {
    const h = createDb('pglite://memory');
    expect(h.kind).toBe('pglite');
    await runMigrations(h);
    await h.close();
  });
  it('cria o cliente Postgres sem conectar até a primeira consulta', async () => {
    const h = createDb('postgres://u:p@127.0.0.1:1/x');
    expect(h.kind).toBe('postgres');
    await h.close();
  });
});
