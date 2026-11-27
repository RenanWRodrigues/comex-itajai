import { describe, expect, it } from 'vitest';
import { devLoginEnabled, devUser, safeNext } from './session';

describe('sessão provisória (até o prompt 19)', () => {
  it('login de desenvolvimento nunca existe em produção', () => {
    expect(devLoginEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(devLoginEnabled({ NODE_ENV: 'test' })).toBe(true);
    expect(devLoginEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(devLoginEnabled({ NODE_ENV: 'development', DEV_LOGIN: 'off' })).toBe(false);
  });
  it('só os papéis conhecidos viram usuário', () => {
    expect(devUser('admin')).toEqual({ email: 'admin@exemplo.dev', role: 'admin' });
    expect(devUser('viewer')).toEqual({ email: 'viewer@exemplo.dev', role: 'viewer' });
    expect(devUser('root')).toBeNull();
    expect(devUser(undefined)).toBeNull();
  });
  it('redireciona só para caminhos do próprio app', () => {
    expect(safeNext('/admin/importar')).toBe('/admin/importar');
    expect(safeNext('/x?y=1&z=2')).toBe('/x?y=1&z=2');
    for (const bad of ['//evil.example', 'https://evil.example', 'javascript:alert(1)', '/\\evil', '', null, undefined]) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});
