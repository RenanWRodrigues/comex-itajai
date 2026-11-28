/**
 * GET /api/rotas?flow=&period=30|90|180&carrier=&port=<UN/LOCODE> → everything /rotas shows (db/queries/rotas.ts).
 * Strict: an invalid filter is HTTP 400.
 */
import { z } from 'zod';
import { rotasData } from '@/db/queries/rotas';
import { apiHandler } from '../_lib/http';
import { parseParams } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const schema = z.object({
  flow: z.enum(['import', 'export'], { error: 'Fluxo deve ser "import" ou "export".' }).optional(),
  period: z.enum(['30', '90', '180'], { error: 'Período deve ser 30, 90 ou 180.' }).default('90'),
  carrier: z.string().regex(/^[\w-]{1,40}$/, { error: 'Armador inválido.' }).optional(),
  port: z.string().regex(/^[A-Z]{2}[A-Z2-9]{3}$/, { error: 'Porto inválido (UN/LOCODE, ex.: CNSHA).' }).optional(),
});

export const GET = apiHandler(async ({ url, db, now }) => {
  const q = parseParams(schema, url.searchParams);
  return rotasData(db, { flow: q.flow ?? 'all', period: Number(q.period) as 30 | 90 | 180, carrier: q.carrier ?? null, port: q.port ?? null }, now);
});
