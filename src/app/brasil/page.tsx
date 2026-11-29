import { getDb } from '@/db/app';
import { brasilData } from '@/db/queries/brasil';
import { brasilFiltersFrom, brasilQuery } from '@/domain/pageFilters';
import { requireUser } from '@/lib/auth/server';
import { BrasilView } from './BrasilView';

export const metadata = { title: 'Comércio exterior Brasil × SC × Itajaí · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Foreign trade Brazil × SC × Itajaí (prompt 16), from Comex Stat; filters then go through /api/brasil. */
export default async function BrasilPage({ searchParams }: { searchParams: SearchParams }) {
  const filters = brasilFiltersFrom(await searchParams);
  await requireUser(`/brasil${brasilQuery(filters)}`);
  return <BrasilView initial={await brasilData(await getDb(), filters)} />;
}
