/**
 * GET /api/torre?flow=import|export&period=30|90|180&carrier=<id> → everything the control tower page shows
 * (db/queries/tower.ts), so a filter change on the page is one request. Strict: an invalid filter is HTTP 400
 * (the page itself falls back to the defaults instead).
 */
import { z } from 'zod';
import { towerData } from '@/db/queries/tower';
import { apiHandler } from '../_lib/http';
import { parseParams } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const schema = z.object({
  flow: z.enum(['import', 'export'], { error: 'Fluxo deve ser "import" ou "export".' }).optional(),
  period: z.enum(['30', '90', '180'], { error: 'Período deve ser 30, 90 ou 180.' }).default('90'),
  carrier: z.string().regex(/^[\w-]{1,40}$/, { error: 'Armador inválido.' }).optional(),
});

export const GET = apiHandler(async ({ url, db, now }) => {
  const q = parseParams(schema, url.searchParams);
  return towerData(db, { flow: q.flow ?? 'all', period: Number(q.period) as 30 | 90 | 180, carrier: q.carrier ?? null }, now);
});
