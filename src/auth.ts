/**
 * Auth.js (NextAuth v5) — prompt 19. E-mail login with a magic link (Resend), database sessions in Postgres through
 * the Drizzle adapter, only domains in ALLOWED_EMAIL_DOMAINS or addresses in ALLOWED_EMAILS (fail closed), ADMIN_EMAILS
 * become admin. Optional "Entrar com Google" (AUTH_GOOGLE_ID/AUTH_GOOGLE_SECRET) with the same lists.
 * Without AUTH_RESEND_KEY outside production the link is written to the server log (no e-mail service needed to
 * develop or test); in production a missing key is a configuration error.
 */
import NextAuth, { type NextAuthConfig } from 'next-auth';
import Google from 'next-auth/providers/google';
import Resend from 'next-auth/providers/resend';
import { DrizzleAdapter } from '@auth/drizzle-adapter';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db/app';
import { accounts, sessions, users, verification_tokens } from '@/db/schema';
import { canSignIn, googleLoginEnabled, roleFor, SESSION_DAYS } from '@/lib/auth/session';
import { createLogger } from '@/lib/log';

const log = createLogger().child({ component: 'auth' });
const isProd = process.env.NODE_ENV === 'production';

function secret(): string | undefined {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  // Development and tests only: a fixed secret so `pnpm dev` works without a .env. Production must set AUTH_SECRET.
  return isProd ? undefined : 'dev-only-secret-ylumora-comex-itajai-never-in-production';
}

export const { handlers, auth, signIn, signOut } = NextAuth(async (): Promise<NextAuthConfig> => {
  const db = await getDb();
  const apiKey = process.env.AUTH_RESEND_KEY;
  const key = secret();
  return {
    adapter: DrizzleAdapter(db, { usersTable: users, accountsTable: accounts, sessionsTable: sessions, verificationTokensTable: verification_tokens }),
    session: { strategy: 'database', maxAge: SESSION_DAYS * 86_400 },
    ...(key ? { secret: key } : {}),
    trustHost: true,
    pages: { signIn: '/login', verifyRequest: '/login/verificar', error: '/login' },
    providers: [
      Resend({
        ...(apiKey ? { apiKey } : {}),
        from: process.env.AUTH_EMAIL_FROM ?? 'Ylumora Comex <login@ylumora.ai>',
        maxAge: 15 * 60, // the magic link is valid for 15 minutes
        ...(!apiKey && !isProd
          ? {
              async sendVerificationRequest({ identifier, url }: { identifier: string; url: string }) {
                // Development/tests: no e-mail service — the link goes to the server log (never in production).
                log.info('auth.magic_link', { email: identifier, url });
              },
            }
          : {}),
      }),
      // "Entrar com Google" (only with AUTH_GOOGLE_ID/AUTH_GOOGLE_SECRET). Linking by e-mail lets someone who first
      // came in by magic link use Google on the same user; safe because canSignIn demands Google's email_verified.
      ...(googleLoginEnabled() ? [Google({ allowDangerousEmailAccountLinking: true })] : []),
    ],
    callbacks: {
      // Refuse addresses outside the access lists before any link is sent (and again when it is used); with Google,
      // also unverified addresses.
      signIn: ({ user, account, profile }) =>
        canSignIn({ email: user.email, provider: account?.provider, ...(profile?.email_verified !== undefined ? { emailVerified: profile.email_verified === true } : {}) }),
    },
    events: {
      async createUser({ user }) {
        if (user.id && user.email) await db.update(users).set({ role: roleFor(user.email) }).where(eq(users.id, user.id));
      },
    },
  };
});
