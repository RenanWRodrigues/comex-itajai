/** GET /admin/importar/modelo/{tipo}: the CSV template of data/templates (admin only). */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { IMPORT_KINDS, type ImportKind } from '@/domain/import/specs';
import { getCurrentUser } from '@/lib/auth/server';

export const runtime = 'nodejs';

const FILES: Record<ImportKind, string> = {
  embarques: 'embarques.csv',
  conteineres: 'conteineres.csv',
  eventos: 'eventos.csv',
  faturas: 'faturas.csv',
};

export async function GET(_req: Request, { params }: { params: Promise<{ tipo: string }> }) {
  const user = await getCurrentUser();
  if (user?.role !== 'admin') return new Response('Acesso negado.', { status: 403 });
  const { tipo } = await params;
  if (!(IMPORT_KINDS as readonly string[]).includes(tipo)) return new Response('Modelo não encontrado.', { status: 404 });
  const file = FILES[tipo as ImportKind];
  const body = await readFile(join(process.cwd(), 'data', 'templates', file));
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="modelo-${file}"`,
      'cache-control': 'private, no-store',
    },
  });
}
