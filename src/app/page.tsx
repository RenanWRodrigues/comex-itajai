import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import controls from '@/components/ui/controls.module.css';
import { getDb } from '@/db/app';
import { towerData } from '@/db/queries/tower';
import { referenceRepo } from '@/db/repos/reference';
import { towerFiltersFrom, towerQuery } from '@/domain/towerFilters';
import { getCurrentUser } from '@/lib/auth/server';
import { devLoginEnabled } from '@/lib/auth/session';
import { appNow } from '@/lib/clock';
import { TowerView } from './TowerView';

export const metadata = { title: 'Torre de controle · Ylumora Comex Itajaí' };
// Data per request (filters in the URL, session cookie); the queries themselves are cheap reads.
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Control tower (prompt 15): the Server Component renders the first state; filters then go through /api/torre. */
export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await getCurrentUser();
  if (!user) return <SignIn next={`/${towerQuery(towerFiltersFrom(params))}`} />;
  const db = await getDb();
  const carriers = await referenceRepo(db).carriers();
  const data = await towerData(db, towerFiltersFrom(params, carriers.map((c) => c.id)), appNow());
  return <TowerView initial={data} />;
}

/** Provisional until prompt 19 (Auth.js): the dashboards need a session; in development, the dev login. */
function SignIn({ next }: { next: string }) {
  const dev = devLoginEnabled();
  return (
    <DashboardShell section="Comex Marítimo · Itajaí–Navegantes" subtitle="Torre de controle de importação e exportação" headline="Entre para ver a torre de controle" highlight="torre">
      <Card title={dev ? 'Login de desenvolvimento' : 'Acesso restrito'}>
        <p>Os indicadores mostram dados operacionais da empresa e só aparecem para quem está conectado.</p>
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
