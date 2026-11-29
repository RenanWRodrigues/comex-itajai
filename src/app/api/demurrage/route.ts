/**
 * GET /api/demurrage?period=30|90|180&carrier=<id> → everything the /demurrage page shows (db/queries/demurrage.ts).
 * Strict: an invalid filter is HTTP 400. (Sub-routes: /matrix, /alerts and /alerts.csv.)
 */
import { z } from 'zod';
import { demurrageData } from '@/db/queries/demurrage';
import { apiHandler } from '../_lib/http';
import { parseParams } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const schema = z.object({
  period: z.enum(['30', '90', '180'], { error: 'Período deve ser 30, 90 ou 180.' }).default('90'),
  carrier: z.string().regex(/^[\w-]{1,40}$/, { error: 'Armador inválido.' }).optional(),
});

export const GET = apiHandler(async ({ url, db, now }) => {
  const q = parseParams(schema, url.searchParams);
  return demurrageData(db, { period: Number(q.period) as 30 | 90 | 180, carrier: q.carrier ?? null }, now);
});
