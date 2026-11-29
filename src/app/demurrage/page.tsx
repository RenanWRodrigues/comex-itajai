import { getDb } from '@/db/app';
import { demurrageData } from '@/db/queries/demurrage';
import { referenceRepo } from '@/db/repos/reference';
import { demurrageFiltersFrom, demurrageQuery } from '@/domain/pageFilters';
import { getCurrentUser } from '@/lib/auth/server';
import { appNow } from '@/lib/clock';
import { SignIn } from '../_lib/SignIn';
import { DemurrageView } from './DemurrageView';

export const metadata = { title: 'Demurrage e alertas · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Demurrage and alerts (prompt 18): costs, alerts (CSV), invoices and the free-time simulator. */
export default async function DemurragePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (!(await getCurrentUser())) return <SignIn section="Demurrage e alertas" what="o demurrage" next={`/demurrage${demurrageQuery(demurrageFiltersFrom(params))}`} />;
  const db = await getDb();
  const carriers = await referenceRepo(db).carriers();
  return <DemurrageView initial={await demurrageData(db, demurrageFiltersFrom(params, carriers.map((c) => c.id)), appNow())} />;
}
