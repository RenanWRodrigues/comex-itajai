import { getDb } from '@/db/app';
import { rotasData } from '@/db/queries/rotas';
import { referenceRepo } from '@/db/repos/reference';
import { rotasFiltersFrom, rotasQuery } from '@/domain/pageFilters';
import { getCurrentUser } from '@/lib/auth/server';
import { appNow } from '@/lib/clock';
import { SignIn } from '../_lib/SignIn';
import { RotasView } from './RotasView';

export const metadata = { title: 'Rotas e armadores · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Routes and carriers (prompt 17); filters (including the port picked on the globe) then go through /api/rotas. */
export default async function RotasPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (!(await getCurrentUser())) return <SignIn section="Rotas e armadores" what="as rotas" next={`/rotas${rotasQuery(rotasFiltersFrom(params))}`} />;
  const db = await getDb();
  const carriers = await referenceRepo(db).carriers();
  return <RotasView initial={await rotasData(db, rotasFiltersFrom(params, carriers.map((c) => c.id)), appNow())} />;
}
