'use server';
/**
 * Server actions of /admin/importar. Both check the admin role and validate the file AGAIN on the server (the
 * browser's preview is never trusted). Limit: 10 MB of text (docs/SECURITY.md "Uploads CSV").
 */
import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/app';
import { importBatch, loadImportContext } from '@/db/importCsv';
import { IMPORT_KINDS, validateCsv, type ImportError, type ImportKind } from '@/domain/import/specs';
import { requireAdmin } from '@/lib/auth/server';
import { redactString } from '@/lib/log';
import { MAX_CSV_BYTES } from './limits';

const PREVIEW_ROWS = 20;
const MAX_ERRORS = 200;

export type Preview = {
  ok: true;
  total: number;
  validCount: number;
  errorCount: number;
  errors: ImportError[];
  preview: Record<string, string>[];
  columns: string[];
  ignoredColumns: string[];
};
export type ActionError = { ok: false; message: string };
export type ImportDone = { ok: true; rows: number; skipped: number };

function checkInput(kind: string, text: string): ActionError | null {
  if (!(IMPORT_KINDS as readonly string[]).includes(kind)) return { ok: false, message: 'Tipo de arquivo inválido.' };
  if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) return { ok: false, message: 'Arquivo maior que 10 MB.' };
  return null;
}

const show = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

async function validateOnServer(kind: ImportKind, text: string) {
  const db = await getDb();
  return { db, result: validateCsv(kind, text, await loadImportContext(db)) };
}

export async function previewImport(kind: string, text: string): Promise<Preview | ActionError> {
  await requireAdmin('/admin/importar');
  const bad = checkInput(kind, text);
  if (bad) return bad;
  const { result } = await validateOnServer(kind as ImportKind, text);
  const columns = Object.keys(result.rows[0] ?? {}).filter((c) => c !== '_line');
  return {
    ok: true,
    total: result.total,
    validCount: result.valid.length,
    errorCount: result.errors.length,
    errors: result.errors.slice(0, MAX_ERRORS),
    preview: result.rows.slice(0, PREVIEW_ROWS).map((r) => Object.fromEntries([['linha', String(r._line)], ...columns.map((c) => [c, show(r[c])])])),
    columns: ['linha', ...columns],
    ignoredColumns: result.ignoredColumns,
  };
}

/** `onlyValid`: the user confirmed importing the valid lines and discarding the ones with errors. */
export async function runImport(kind: string, text: string, onlyValid: boolean): Promise<ImportDone | ActionError> {
  const user = await requireAdmin('/admin/importar');
  const bad = checkInput(kind, text);
  if (bad) return bad;
  const { db, result } = await validateOnServer(kind as ImportKind, text);
  if (result.errors.some((e) => e.line === 1)) return { ok: false, message: 'O cabeçalho do arquivo tem problemas: corrija e envie de novo.' };
  if (result.errors.length && !onlyValid) return { ok: false, message: `O arquivo tem ${result.errors.length} erro(s): corrija ou confirme importar só as linhas válidas.` };
  if (!result.valid.length) return { ok: false, message: 'Nenhuma linha válida para importar.' };
  try {
    const done = await importBatch(db, kind as ImportKind, result.valid.map((v) => v.item), user.email);
    revalidatePath('/', 'layout');
    return { ok: true, rows: done.rows, skipped: result.total - result.valid.length };
  } catch (e) {
    const err = e as Error & { cause?: Error };
    return { ok: false, message: `A importação falhou e nada foi gravado: ${redactString(err.cause?.message ?? err.message).slice(0, 200)}` };
  }
}
