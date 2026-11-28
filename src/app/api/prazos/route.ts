/**
 * GET /api/prazos?flow=&period=30|90|180&carrier= → everything /prazos shows (db/queries/prazos.ts). The selected
 * shipment (?embarque=) lives only in the page URL: its Gantt comes from the same payload. Strict: invalid → 400.
 */
import { z } from 'zod';
import { prazosData } from '@/db/queries/prazos';
import { apiHandler } from '../_lib/http';
import { parseParams } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const schema = z.object({
  flow: z.enum(['import', 'export'], { error: 'Fluxo deve ser "import" ou "export".' }).optional(),
  period: z.enum(['30', '90', '180'], { error: 'Período deve ser 30, 90 ou 180.' }).default('90'),
  carrier: z.string().regex(/^[\w-]{1,40}$/, { error: 'Armador inválido.' }).optional(),
  embarque: z.string().regex(/^[\w./-]{1,40}$/, { error: 'Embarque inválido.' }).optional(),
});

export const GET = apiHandler(async ({ url, db, now }) => {
  const q = parseParams(schema, url.searchParams);
  return prazosData(db, { flow: q.flow ?? 'all', period: Number(q.period) as 30 | 90 | 180, carrier: q.carrier ?? null, booking: q.embarque ?? null }, now);
});
