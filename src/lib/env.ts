/**
 * Server environment (prompt 21): which deployment this is and whether its variables are complete. Checked once when
 * the server boots (src/instrumentation.ts) and by the Vercel build (scripts/vercel-build.ts), so a missing variable
 * stops the deploy instead of surfacing as a 500 on the first request. Messages name the variable, never its value.
 *
 * Deployments (docs/adr/0005-deploy.md):
 * - development: local `pnpm dev`, tests, Lighthouse (`next start` with NODE_ENV=production but no VERCEL_ENV);
 * - preview: Vercel preview of a pull request — Neon branch with simulated data;
 * - staging: Vercel preview of the `staging` branch (STAGING_BRANCH) — Neon branch, real public sources;
 * - production: Vercel production — Neon main branch, every source.
 */
import { z } from 'zod';

export const APP_ENVS = ['development', 'preview', 'staging', 'production'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

type Env = Record<string, string | undefined>;

const opt = z.string().trim().optional();
const filled = (v: string | undefined): v is string => !!v && v.trim() !== '';

/** Deployment of an environment: APP_ENV when set; on Vercel, from VERCEL_ENV and the branch; elsewhere development. */
export function appEnvOf(env: Env): AppEnv {
  const explicit = env.APP_ENV?.trim();
  if (explicit && (APP_ENVS as readonly string[]).includes(explicit)) return explicit as AppEnv;
  if (env.VERCEL_ENV === 'production') return 'production';
  if (env.VERCEL_ENV === 'preview') return env.VERCEL_GIT_COMMIT_REF === (env.STAGING_BRANCH?.trim() || 'staging') ? 'staging' : 'preview';
  return 'development';
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).optional(),
    APP_ENV: z.enum(APP_ENVS).optional(),
    VERCEL_ENV: z.enum(['development', 'preview', 'production']).optional(),
    VERCEL_GIT_COMMIT_REF: opt,
    STAGING_BRANCH: opt,
    DATABASE_URL: opt,
    AUTH_SECRET: opt,
    AUTH_RESEND_KEY: opt,
    AUTH_EMAIL_FROM: opt,
    ALLOWED_EMAIL_DOMAINS: opt,
    ALLOWED_EMAILS: opt,
    AUTH_GOOGLE_ID: opt,
    AUTH_GOOGLE_SECRET: opt,
    ADMIN_EMAILS: opt,
    APP_NOW: opt,
    SISCOMEX_ENABLED: z.enum(['true', 'false']).optional(),
    SISCOMEX_PFX_BASE64: opt,
    SISCOMEX_PFX_PASSWORD: opt,
  })
  .superRefine((e, ctx) => {
    const need = (key: keyof typeof e, message: string) => ctx.addIssue({ code: 'custom', path: [key], message: `${key} ${message}` });
    const appEnv = appEnvOf(e);
    const deployed = appEnv !== 'development';

    if (e.NODE_ENV === 'production' || deployed) {
      if (!filled(e.DATABASE_URL)) need('DATABASE_URL', 'é obrigatória em produção (Postgres/Neon).');
      if (!filled(e.AUTH_SECRET)) need('AUTH_SECRET', 'é obrigatória em produção (gere com `openssl rand -base64 32`).');
      const domains = (e.ALLOWED_EMAIL_DOMAINS ?? '').split(',').filter((d) => d.trim());
      const emails = (e.ALLOWED_EMAILS ?? '').split(',').filter((d) => d.trim());
      if (!domains.length && !emails.length) {
        need('ALLOWED_EMAIL_DOMAINS', 'e ALLOWED_EMAILS vazias bloqueiam todo login: informe ALLOWED_EMAIL_DOMAINS ou ALLOWED_EMAILS.');
      }
    }
    const badEmail = (e.ALLOWED_EMAILS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .some((s) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
    if (badEmail) need('ALLOWED_EMAILS', 'deve listar e-mails completos (nome@dominio), separados por vírgula; domínios vão em ALLOWED_EMAIL_DOMAINS.');
    if (deployed) {
      if (filled(e.DATABASE_URL) && !/^postgres(ql)?:\/\//.test(e.DATABASE_URL)) need('DATABASE_URL', 'deve ser postgres:// num ambiente publicado (PGlite não é compartilhado entre instâncias).');
      if (filled(e.AUTH_SECRET) && e.AUTH_SECRET.length < 32) need('AUTH_SECRET', 'precisa de pelo menos 32 caracteres.');
      if (filled(e.APP_NOW)) need('APP_NOW', 'fixa o relógio e só vale em desenvolvimento e testes.');
    }
    if (appEnv === 'staging' || appEnv === 'production') {
      if (!filled(e.AUTH_RESEND_KEY)) need('AUTH_RESEND_KEY', 'é obrigatória: sem ela o link de login não é enviado.');
      if (!filled(e.AUTH_EMAIL_FROM)) need('AUTH_EMAIL_FROM', 'é obrigatória (remetente verificado no Resend).');
    }
    if (filled(e.AUTH_GOOGLE_ID) !== filled(e.AUTH_GOOGLE_SECRET)) {
      if (!filled(e.AUTH_GOOGLE_ID)) need('AUTH_GOOGLE_ID', 'falta: o login com Google precisa de AUTH_GOOGLE_ID e AUTH_GOOGLE_SECRET juntos.');
      else need('AUTH_GOOGLE_SECRET', 'falta: o login com Google precisa de AUTH_GOOGLE_ID e AUTH_GOOGLE_SECRET juntos.');
    }
    if (e.SISCOMEX_ENABLED === 'true') {
      if (!filled(e.SISCOMEX_PFX_BASE64)) need('SISCOMEX_PFX_BASE64', 'é obrigatória com SISCOMEX_ENABLED=true (certificado e-CNPJ em base64).');
      if (!filled(e.SISCOMEX_PFX_PASSWORD)) need('SISCOMEX_PFX_PASSWORD', 'é obrigatória com SISCOMEX_ENABLED=true.');
    }
  })
  .transform((e) => ({ ...e, appEnv: appEnvOf(e) }));

export type ServerEnv = z.infer<typeof envSchema>;

/** Every problem of an environment, one line each ("VAR …"); empty when it is valid. Never includes values. */
export function envProblems(env: Env): string[] {
  const r = envSchema.safeParse(env);
  if (r.success) return [];
  return r.error.issues.map((i) => (i.code === 'custom' ? i.message : `${i.path.join('.')}: valor inválido (${i.message}).`));
}

/** The parsed environment, or an Error that lists every problem (the server refuses to start). */
export function assertEnv(env: Env = process.env): ServerEnv {
  const problems = envProblems(env);
  if (problems.length) throw new Error(`Configuração inválida do servidor:\n- ${problems.join('\n- ')}`);
  return envSchema.parse(env);
}
