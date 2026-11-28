/**
 * GET /api/porto?meses=6|12|24&portos=BRNVT,BRPNG,… → everything the /porto page shows (db/queries/porto.ts).
 * Strict: an invalid filter is HTTP 400. Data from ANTAQ (port_calls); empty while the connector is deferred.
 */
import { z } from 'zod';
import { portoData } from '@/db/queries/porto';
import { COMPARE_PORTS } from '@/domain/pageFilters';
import { apiHandler } from '../_lib/http';
import { parseParams } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const schema = z.object({
  meses: z.enum(['6', '12', '24'], { error: 'Período deve ser 6, 12 ou 24 meses.' }).default('12'),
  portos: z
    .string()
    .refine((s) => s.split(',').filter(Boolean).every((p) => (COMPARE_PORTS as readonly string[]).includes(p)), { error: `Portos de comparação: ${COMPARE_PORTS.join(', ')}.` })
    .optional(),
});

export const GET = apiHandler(async ({ url, db, now }) => {
  // `portos=` (empty) is a valid choice — "no comparison port" — so read it before paramsOf drops empty values.
  const raw = url.searchParams.get('portos');
  const q = parseParams(schema, url.searchParams);
  const compare = raw === null ? ['BRNVT'] : [...new Set((q.portos ?? '').split(',').filter(Boolean))];
  return portoData(db, { months: Number(q.meses) as 6 | 12 | 24, compare }, now);
});
