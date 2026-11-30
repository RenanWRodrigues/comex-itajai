import { afterEach, describe, expect, it, vi } from 'vitest';

const signIn = vi.fn();
vi.mock('next-auth', () => ({ AuthError: class AuthError extends Error {} }));
vi.mock('@/auth', () => ({ signIn: (...a: unknown[]) => signIn(...a) }));
const redirect = vi.fn((url: string) => {
  throw Object.assign(new Error('NEXT_REDIRECT'), { url });
});
vi.mock('next/navigation', () => ({ redirect: (u: string) => redirect(u) }));

const { signInWithGoogle } = await import('./actions');

const form = (next?: string) => {
  const f = new FormData();
  if (next !== undefined) f.set('next', next);
  return f;
};

afterEach(() => {
  signIn.mockReset();
  vi.unstubAllEnvs();
});

describe('signInWithGoogle', () => {
  it('manda para o Google voltando ao caminho pedido', async () => {
    vi.stubEnv('AUTH_GOOGLE_ID', 'id');
    vi.stubEnv('AUTH_GOOGLE_SECRET', 's');
    signIn.mockResolvedValue(undefined);
    await signInWithGoogle(form('/rotas?port=CNSHA'));
    expect(signIn).toHaveBeenCalledWith('google', { redirectTo: '/rotas?port=CNSHA' });
  });

  it('nunca volta para outro site (open redirect)', async () => {
    vi.stubEnv('AUTH_GOOGLE_ID', 'id');
    vi.stubEnv('AUTH_GOOGLE_SECRET', 's');
    await signInWithGoogle(form('https://evil.example'));
    expect(signIn).toHaveBeenCalledWith('google', { redirectTo: '/' });
  });

  it('sem Google configurado, volta ao login com erro e não chama o Auth.js', async () => {
    await expect(signInWithGoogle(form('/'))).rejects.toMatchObject({ url: '/login?error=Configuration&next=%2F' });
    expect(signIn).not.toHaveBeenCalled();
  });
});
