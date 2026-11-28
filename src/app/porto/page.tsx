import { getDb } from '@/db/app';
import { portoData } from '@/db/queries/porto';
import { portoFiltersFrom, portoQuery } from '@/domain/pageFilters';
import { getCurrentUser } from '@/lib/auth/server';
import { appNow } from '@/lib/clock';
import { SignIn } from '../_lib/SignIn';
import { PortoView } from './PortoView';

export const metadata = { title: 'Complexo portuário Itajaí–Navegantes · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Itajaí–Navegantes port complex (prompt 16), from ANTAQ vessel calls; filters then go through /api/porto. */
export default async function PortoPage({ searchParams }: { searchParams: SearchParams }) {
  const filters = portoFiltersFrom(await searchParams);
  if (!(await getCurrentUser())) return <SignIn section="Complexo portuário Itajaí–Navegantes" what="o porto" next={`/porto${portoQuery(filters)}`} />;
  return <PortoView initial={await portoData(await getDb(), filters, appNow())} />;
}
