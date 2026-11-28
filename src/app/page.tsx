import { getDb } from '@/db/app';
import { towerData } from '@/db/queries/tower';
import { referenceRepo } from '@/db/repos/reference';
import { towerFiltersFrom, towerQuery } from '@/domain/towerFilters';
import { getCurrentUser } from '@/lib/auth/server';
import { appNow } from '@/lib/clock';
import { SignIn } from './_lib/SignIn';
import { TowerView } from './TowerView';

export const metadata = { title: 'Torre de controle · Ylumora Comex Itajaí' };
// Data per request (filters in the URL, session cookie); the queries themselves are cheap reads.
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Control tower (prompt 15): the Server Component renders the first state; filters then go through /api/torre. */
export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await getCurrentUser();
  if (!user) return <SignIn section="Comex Marítimo · Itajaí–Navegantes" what="a torre de controle" next={`/${towerQuery(towerFiltersFrom(params))}`} />;
  const db = await getDb();
  const carriers = await referenceRepo(db).carriers();
  const data = await towerData(db, towerFiltersFrom(params, carriers.map((c) => c.id)), appNow());
  return <TowerView initial={data} />;
}
