'use server';

import { AuthError } from 'next-auth';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { signIn } from '@/auth';
import { googleLoginEnabled, safeNext } from '@/lib/auth/session';

const schema = z.object({ email: z.string().trim().toLowerCase().email(), next: z.string().optional() });

/** Sends the magic link. Domain rules live in the Auth.js signIn callback (src/auth.ts); errors come back as ?error=. */
export async function sendMagicLink(form: FormData): Promise<void> {
  const parsed = schema.safeParse({ email: form.get('email'), next: form.get('next') ?? undefined });
  const next = safeNext(typeof form.get('next') === 'string' ? (form.get('next') as string) : '/');
  if (!parsed.success) redirect(`/login?error=EmailInvalido&next=${encodeURIComponent(next)}`);
  let error: string | null = null;
  try {
    // redirect: false — Auth.js would send the browser to /api/auth/verify-request, an API route the client router
    // cannot navigate to; we go straight to our own page instead.
    const url = await signIn('resend', { email: parsed.data.email, redirectTo: next, redirect: false });
    error = typeof url === 'string' ? new URL(url, 'http://localhost').searchParams.get('error') : null;
  } catch (e) {
    if (!(e instanceof AuthError)) throw e;
    error = e.type;
  }
  if (error) redirect(`/login?error=${encodeURIComponent(error)}&next=${encodeURIComponent(next)}`);
  redirect(`/login/verificar?next=${encodeURIComponent(next)}`);
}

/**
 * "Entrar com Google": Auth.js redirects to Google and back to /api/auth/callback/google, then to `next`. The access
 * lists and the verified-e-mail rule are checked in the signIn callback (src/auth.ts → canSignIn).
 */
export async function signInWithGoogle(form: FormData): Promise<void> {
  const next = safeNext(typeof form.get('next') === 'string' ? (form.get('next') as string) : '/');
  if (!googleLoginEnabled()) redirect(`/login?error=Configuration&next=${encodeURIComponent(next)}`);
  await signIn('google', { redirectTo: next });
}
