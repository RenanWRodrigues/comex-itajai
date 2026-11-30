import { describe, expect, it } from 'vitest';
import { appEnvOf, assertEnv, envProblems, envSchema } from '@/lib/env';

const SECRET = 'x'.repeat(32);
/** A complete deployed environment (staging/production on Vercel). */
const deployed = {
  NODE_ENV: 'production',
  VERCEL_ENV: 'production',
  DATABASE_URL: 'postgres://u:p@db.neon.tech/app',
  AUTH_SECRET: SECRET,
  ALLOWED_EMAIL_DOMAINS: 'empresa.com.br',
  AUTH_RESEND_KEY: 're_123',
  AUTH_EMAIL_FROM: 'Ylumora <login@empresa.com.br>',
};

describe('envSchema (vetores do prompt 21)', () => {
  it('falha cedo quando variável obrigatória falta em produção', () => {
    expect(() => envSchema.parse({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
  });

  it('aceita SISCOMEX desligado sem certificado', () => {
    expect(() =>
      envSchema.parse({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x', AUTH_SECRET: 'y', ALLOWED_EMAIL_DOMAINS: 'a.com', SISCOMEX_ENABLED: 'false' }),
    ).not.toThrow();
  });
});

describe('envSchema', () => {
  it('desenvolvimento não exige nada (PGlite, login de desenvolvimento)', () => {
    expect(envSchema.parse({}).appEnv).toBe('development');
    expect(envSchema.parse({ NODE_ENV: 'test' }).appEnv).toBe('development');
  });

  it('produção lista cada variável que falta, sem mostrar valores', () => {
    const problems = envProblems({ NODE_ENV: 'production', DATABASE_URL: 'postgres://segredo@host/db' });
    expect(problems.join('\n')).toMatch(/AUTH_SECRET/);
    expect(problems.join('\n')).toMatch(/ALLOWED_EMAIL_DOMAINS/);
    expect(problems.join('\n')).not.toMatch(/segredo/);
  });

  it('ALLOWED_EMAIL_DOMAINS só com espaços conta como vazio', () => {
    expect(envProblems({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x', AUTH_SECRET: 'y', ALLOWED_EMAIL_DOMAINS: ' , ' }).join()).toMatch(/ALLOWED_EMAIL_DOMAINS/);
  });

  it('basta uma das listas de acesso: domínios ou e-mails exatos (ALLOWED_EMAILS)', () => {
    const base = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x', AUTH_SECRET: 'y' };
    expect(envProblems({ ...base, ALLOWED_EMAILS: 'dono@gmail.com' })).toEqual([]);
    expect(envProblems({ ...base, ALLOWED_EMAILS: ' , ' }).join()).toMatch(/ALLOWED_EMAIL_DOMAINS ou ALLOWED_EMAILS/);
  });

  it('login com Google exige o par AUTH_GOOGLE_ID e AUTH_GOOGLE_SECRET', () => {
    const base = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x', AUTH_SECRET: 'y', ALLOWED_EMAILS: 'dono@gmail.com' };
    expect(envProblems({ ...base, AUTH_GOOGLE_ID: 'id' }).join()).toMatch(/AUTH_GOOGLE_SECRET/);
    expect(envProblems({ ...base, AUTH_GOOGLE_SECRET: 's' }).join()).toMatch(/AUTH_GOOGLE_ID/);
    expect(envProblems({ ...base, AUTH_GOOGLE_ID: 'id', AUTH_GOOGLE_SECRET: 's' })).toEqual([]);
  });

  it('ALLOWED_EMAILS só aceita endereços completos', () => {
    const base = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x', AUTH_SECRET: 'y', ALLOWED_EMAIL_DOMAINS: 'a.com' };
    expect(envProblems({ ...base, ALLOWED_EMAILS: 'gmail.com' }).join()).toMatch(/ALLOWED_EMAILS/);
    expect(envProblems({ ...base, ALLOWED_EMAILS: 'dono@gmail.com,@gmail.com' }).join()).toMatch(/ALLOWED_EMAILS/);
  });

  it('ambiente publicado completo passa', () => {
    expect(envProblems(deployed)).toEqual([]);
    expect(envSchema.parse(deployed).appEnv).toBe('production');
  });

  it('ambiente publicado exige Postgres de verdade, segredo forte e e-mail de login', () => {
    const p = envProblems({ ...deployed, DATABASE_URL: 'pglite://memory', AUTH_SECRET: 'curto', AUTH_RESEND_KEY: '', AUTH_EMAIL_FROM: undefined });
    const all = p.join('\n');
    expect(all).toMatch(/DATABASE_URL.*postgres/);
    expect(all).toMatch(/AUTH_SECRET.*32/);
    expect(all).toMatch(/AUTH_RESEND_KEY/);
    expect(all).toMatch(/AUTH_EMAIL_FROM/);
  });

  it('preview publicado também precisa do banco (branch do Neon), mas não de e-mail real', () => {
    const preview = { NODE_ENV: 'production', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'feat/x', AUTH_SECRET: SECRET, ALLOWED_EMAIL_DOMAINS: 'a.com' };
    expect(envProblems(preview).join()).toMatch(/DATABASE_URL/);
    expect(envProblems({ ...preview, DATABASE_URL: 'postgres://x' })).toEqual([]);
  });

  it('SISCOMEX ligado exige certificado e senha', () => {
    const all = envProblems({ ...deployed, SISCOMEX_ENABLED: 'true' }).join('\n');
    expect(all).toMatch(/SISCOMEX_PFX_BASE64/);
    expect(all).toMatch(/SISCOMEX_PFX_PASSWORD/);
    expect(envProblems({ ...deployed, SISCOMEX_ENABLED: 'true', SISCOMEX_PFX_BASE64: 'AAAA', SISCOMEX_PFX_PASSWORD: 'p' })).toEqual([]);
  });

  it('APP_NOW e login de desenvolvimento nunca em ambiente publicado', () => {
    expect(envProblems({ ...deployed, APP_NOW: '2026-11-24T12:00:00-03:00' }).join()).toMatch(/APP_NOW/);
  });

  it('valor inválido de enum é apontado pelo nome', () => {
    expect(envProblems({ SISCOMEX_ENABLED: 'sim' }).join()).toMatch(/SISCOMEX_ENABLED/);
    expect(envProblems({ APP_ENV: 'qa' }).join()).toMatch(/APP_ENV/);
  });
});

describe('appEnvOf', () => {
  it('APP_ENV explícito vence', () => {
    expect(appEnvOf({ APP_ENV: 'staging', VERCEL_ENV: 'production' })).toBe('staging');
  });
  it('na Vercel: produção, branch staging e demais previews', () => {
    expect(appEnvOf({ VERCEL_ENV: 'production' })).toBe('production');
    expect(appEnvOf({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'staging' })).toBe('staging');
    expect(appEnvOf({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'feat/x' })).toBe('preview');
    expect(appEnvOf({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'release', STAGING_BRANCH: 'release' })).toBe('staging');
    expect(appEnvOf({ VERCEL_ENV: 'development' })).toBe('development');
  });
  it('fora da Vercel: desenvolvimento', () => {
    expect(appEnvOf({ NODE_ENV: 'production' })).toBe('development');
  });
});

describe('assertEnv', () => {
  it('lança um erro legível com todos os problemas', () => {
    expect(() => assertEnv({ NODE_ENV: 'production' })).toThrow(/Configuração inválida[\s\S]*DATABASE_URL[\s\S]*AUTH_SECRET/);
  });
  it('devolve o ambiente resolvido quando está tudo certo', () => {
    expect(assertEnv(deployed).appEnv).toBe('production');
  });
});
