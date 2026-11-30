import { describe, expect, it } from 'vitest';
import { cookieValue, devEmail, devLoginEnabled, isAllowedEmail, roleFor, safeNext, sessionTokenFrom } from './session';

describe('regras de acesso (prompt 19)', () => {
  it('só e-mails dos domínios permitidos; sem lista, ninguém (fail closed)', () => {
    const env = { ALLOWED_EMAIL_DOMAINS: 'empresa.com.br, Filial.com.br' };
    expect(isAllowedEmail('ana@empresa.com.br', env)).toBe(true);
    expect(isAllowedEmail('  Ana@EMPRESA.com.br ', env)).toBe(true);
    expect(isAllowedEmail('bia@filial.com.br', env)).toBe(true);
    expect(isAllowedEmail('carla@gmail.com', env)).toBe(false);
    expect(isAllowedEmail('x@sub.empresa.com.br', env)).toBe(false); // exact domain only
    expect(isAllowedEmail('x@empresa.com.br.evil.com', env)).toBe(false);
    expect(isAllowedEmail('sem-arroba', env)).toBe(false);
    expect(isAllowedEmail(null, env)).toBe(false);
    expect(isAllowedEmail('ana@empresa.com.br', {})).toBe(false);
  });

  it('ALLOWED_EMAILS libera e-mails exatos sem abrir o domínio inteiro', () => {
    const env = { ALLOWED_EMAIL_DOMAINS: 'empresa.com.br', ALLOWED_EMAILS: ' Dono@Gmail.com , consultor@outlook.com' };
    expect(isAllowedEmail('dono@gmail.com', env)).toBe(true);
    expect(isAllowedEmail('  DONO@gmail.COM ', env)).toBe(true);
    expect(isAllowedEmail('consultor@outlook.com', env)).toBe(true);
    expect(isAllowedEmail('outra.pessoa@gmail.com', env)).toBe(false); // gmail.com itself stays closed
    expect(isAllowedEmail('dono@gmail.com.evil.com', env)).toBe(false);
    expect(isAllowedEmail('ana@empresa.com.br', env)).toBe(true); // domains still work
    expect(isAllowedEmail('dono@gmail.com', { ALLOWED_EMAILS: 'dono@gmail.com' })).toBe(true); // only the list
    expect(isAllowedEmail('dono@gmail.com', { ALLOWED_EMAILS: ' , ' })).toBe(false);
  });

  it('ADMIN_EMAILS viram admin; o resto é viewer', () => {
    const env = { ADMIN_EMAILS: 'chefe@empresa.com.br' };
    expect(roleFor('Chefe@Empresa.com.br', env)).toBe('admin');
    expect(roleFor('ana@empresa.com.br', env)).toBe('viewer');
    expect(roleFor('ana@empresa.com.br', {})).toBe('viewer');
  });

  it('login de desenvolvimento nunca existe em produção', () => {
    expect(devLoginEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(devLoginEnabled({ NODE_ENV: 'test' })).toBe(true);
    expect(devLoginEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(devLoginEnabled({ NODE_ENV: 'development', DEV_LOGIN: 'off' })).toBe(false);
    expect(devEmail('admin')).toBe('admin@exemplo.dev');
  });

  it('redireciona só para caminhos do próprio app', () => {
    expect(safeNext('/admin/importar')).toBe('/admin/importar');
    expect(safeNext('/x?y=1&z=2')).toBe('/x?y=1&z=2');
    for (const bad of ['//evil.example', 'https://evil.example', 'javascript:alert(1)', '/\\evil', '', null, undefined]) {
      expect(safeNext(bad)).toBe('/');
    }
  });

  it('lê o token da sessão do cabeçalho Cookie (o seguro primeiro)', () => {
    expect(sessionTokenFrom('a=1; authjs.session-token=abc')).toBe('abc');
    expect(sessionTokenFrom('authjs.session-token=abc; __Secure-authjs.session-token=sec')).toBe('sec');
    expect(sessionTokenFrom('authjs.session-tokenx=abc')).toBeUndefined();
    expect(sessionTokenFrom(null)).toBeUndefined();
    expect(cookieValue('a=1; b=x%20y', 'b')).toBe('x y');
  });
});
