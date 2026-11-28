/**
 * GET /api/brasil?flow=import|export&recorte=brasil|sc|urf-itajai|municipios&ano=AAAA&mes=1–12&sh2=NN → everything
 * the /brasil page shows (db/queries/brasil.ts). Strict: an invalid filter is HTTP 400.
 */
import { z } from 'zod';
import { brasilData } from '@/db/queries/brasil';
import { RECORTES, type Recorte } from '@/domain/pageFilters';
import { apiHandler } from '../_lib/http';
import { parseParams } from '../_lib/filters';

export const runtime = 'nodejs';
export const revalidate = 300;

const schema = z.object({
  flow: z.enum(['import', 'export'], { error: 'Fluxo deve ser "import" ou "export".' }).default('import'),
  recorte: z.enum(RECORTES.map((r) => r.value) as [Recorte, ...Recorte[]], { error: 'Recorte deve ser brasil, sc, urf-itajai ou municipios.' }).default('brasil'),
  ano: z.coerce.number({ error: 'Ano inválido.' }).int({ error: 'Ano inválido.' }).min(1997, { error: 'Ano inválido.' }).max(2100, { error: 'Ano inválido.' }).optional(),
  mes: z.coerce.number({ error: 'Mês inválido.' }).int({ error: 'Mês inválido.' }).min(1, { error: 'Mês entre 1 e 12.' }).max(12, { error: 'Mês entre 1 e 12.' }).optional(),
  sh2: z.string().regex(/^\d{2}$/, { error: 'Capítulo SH2 com 2 dígitos, ex.: 84.' }).optional(),
});

export const GET = apiHandler(async ({ url, db }) => {
  const q = parseParams(schema, url.searchParams);
  return brasilData(db, { flow: q.flow, recorte: q.recorte, year: q.ano ?? null, month: q.mes ?? null, sh2: q.sh2 ?? null });
});
