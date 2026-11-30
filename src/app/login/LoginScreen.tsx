import { redirect } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import controls from '@/components/ui/controls.module.css';
import { getCurrentUser } from '@/lib/auth/server';
import { devLoginEnabled, googleLoginEnabled, safeNext } from '@/lib/auth/session';
import { sendMagicLink, signInWithGoogle } from './actions';
import styles from './login.module.css';

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Auth.js error codes → pt-BR messages (anything else falls back to a generic one). */
const ERRORS: Record<string, string> = {
  AccessDenied: 'Este e-mail não está autorizado. Use o e-mail da empresa ou fale com a equipe responsável.',
  Verification: 'O link expirou ou já foi usado. Peça um novo abaixo.',
  EmailInvalido: 'Informe um e-mail válido.',
  Configuration: 'Este tipo de login não está configurado neste ambiente.',
  OAuthAccountNotLinked: 'Este e-mail já está ligado a outra forma de login. Entre pelo link de e-mail.',
  OAuthCallbackError: 'O Google não confirmou o login. Tente de novo.',
};

/**
 * Login screen. `sent` = the "check your e-mail" state, served at /login/verificar (Auth.js appends its own
 * `?provider=…&type=…` to pages.verifyRequest, so the state cannot live in a query parameter of /login).
 */
export async function LoginScreen({ searchParams, sent }: { searchParams: SearchParams; sent: boolean }) {
  const params = await searchParams;
  const next = safeNext(one(params.next) ?? one(params.callbackUrl) ?? '/');
  if (await getCurrentUser()) redirect(next);
  const error = one(params.error);
  const dev = devLoginEnabled();
  const google = googleLoginEnabled();
  return (
    <DashboardShell section="Comex Marítimo · Itajaí–Navegantes" headline="Entre com o e-mail da empresa" highlight="e-mail" lede="Enviamos um link de acesso que vale por 15 minutos. Não há senha.">
      <div className={styles.wrap}>
        <Card title={sent ? 'Confira seu e-mail' : 'Receber link de acesso'}>
          {error ? (
            <p role="alert" className={styles.error} data-error={error}>
              {ERRORS[error] ?? 'Não foi possível entrar agora. Tente de novo em instantes.'}
            </p>
          ) : null}
          {sent ? (
            <p role="status" className={styles.ok}>
              Se o e-mail estiver autorizado, o link de acesso chega em instantes. Ele vale por 15 minutos e só pode ser usado uma vez.
            </p>
          ) : null}
          {google && !sent ? (
            <form action={signInWithGoogle} className={styles.google}>
              <input type="hidden" name="next" value={next} />
              <button type="submit" className={controls.button}>
                Entrar com Google
              </button>
              <p className={styles.or}>ou receba um link por e-mail</p>
            </form>
          ) : null}
          <form action={sendMagicLink} className={styles.form}>
            <input type="hidden" name="next" value={next} />
            <label className={`${controls.field} ${styles.field}`} htmlFor="login-email">
              E-mail
              <input id="login-email" name="email" type="email" required autoComplete="email" inputMode="email" className={`${controls.select} ${styles.email}`} placeholder="nome@empresa.com.br" />
            </label>
            <button type="submit" className={controls.button}>
              Enviar link de acesso
            </button>
          </form>
        </Card>
        {dev ? (
          <Card title="Login de desenvolvimento" subtitle="Só fora de produção · sem AUTH_RESEND_KEY o link de e-mail aparece no terminal do servidor">
            {/* Plain <a>: next/link would try a client-side navigation to an API route. */}
            <p className={styles.devLinks}>
              <a className={controls.button} href={`/api/dev/login?role=viewer&next=${encodeURIComponent(next)}`}>
                Entrar como leitor
              </a>
              <a className={controls.button} href={`/api/dev/login?role=admin&next=${encodeURIComponent(next)}`}>
                Entrar como admin
              </a>
            </p>
          </Card>
        ) : null}
      </div>
    </DashboardShell>
  );
}
