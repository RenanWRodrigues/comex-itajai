import { getDb } from '@/db/app';
import { prazosData } from '@/db/queries/prazos';
import { referenceRepo } from '@/db/repos/reference';
import { prazosFiltersFrom, prazosQuery } from '@/domain/pageFilters';
import { getCurrentUser } from '@/lib/auth/server';
import { appNow } from '@/lib/clock';
import { SignIn } from '../_lib/SignIn';
import { PrazosView } from './PrazosView';

export const metadata = { title: 'Prazos e desembaraço · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Lead time and clearance (prompt 17); filters then go through /api/prazos, the chosen shipment stays in the URL. */
export default async function PrazosPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (!(await getCurrentUser())) return <SignIn section="Prazos e desembaraço" what="os prazos" next={`/prazos${prazosQuery(prazosFiltersFrom(params))}`} />;
  const db = await getDb();
  const carriers = await referenceRepo(db).carriers();
  return <PrazosView initial={await prazosData(db, prazosFiltersFrom(params, carriers.map((c) => c.id)), appNow())} />;
}
