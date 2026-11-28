import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import controls from '@/components/ui/controls.module.css';
import { devLoginEnabled } from '@/lib/auth/session';

/** Provisional until prompt 19 (Auth.js): the dashboards need a session; in development, the dev login. */
export function SignIn({ section, what, next }: { section: string; what: string; next: string }) {
  const dev = devLoginEnabled();
  return (
    <DashboardShell section={section} headline={`Entre para ver ${what}`} highlight={what.split(' ').at(-1)!}>
      <Card title={dev ? 'Login de desenvolvimento' : 'Acesso restrito'}>
        <p>Os indicadores mostram dados da empresa e só aparecem para quem está conectado.</p>
        {dev ? (
          <p>
            <Link className={controls.button} href={`/api/dev/login?role=viewer&next=${encodeURIComponent(next)}`} prefetch={false}>
              Entrar como leitor
            </Link>
          </p>
        ) : (
          <p>O login chega em breve. Se precisar de acesso, fale com a equipe responsável.</p>
        )}
      </Card>
    </DashboardShell>
  );
}
