'use client';
/**
 * Upload flow: choose the type → choose the file (read in the browser: UTF-8 or Windows-1252) → the server
 * validates and returns a preview of the first 20 lines and the errors per line → "Importar" (only with 0 errors),
 * or "Importar válidas" after an explicit confirmation. The server validates again before writing.
 */
// Before any Zod parse in the browser: no `new Function` probe under the production CSP.
import '@/app/_lib/zodBrowser';
import { useId, useRef, useState, useTransition } from 'react';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Select } from '@/components/ui/Select';
import { Table, type Column } from '@/components/ui/Table';
import controls from '@/components/ui/controls.module.css';
import { decodeCsvBytes } from '@/domain/import/csv';
import { IMPORT_KINDS, KIND_LABEL, type ImportError, type ImportKind } from '@/domain/import/specs';
import { previewImport, runImport, type ActionError, type ImportDone, type Preview } from './actions';
import { MAX_CSV_BYTES } from './limits';
import styles from './import.module.css';

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;

const ERROR_COLUMNS: readonly Column<ImportError>[] = [
  { key: 'line', header: 'Linha', numeric: true },
  { key: 'column', header: 'Coluna' },
  { key: 'value', header: 'Valor' },
  { key: 'message', header: 'Problema' },
];

export function ImportForm() {
  const [kind, setKind] = useState<ImportKind>('embarques');
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [done, setDone] = useState<ImportDone | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmValid, setConfirmValid] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const fileId = useId();

  const reset = () => {
    setPreview(null);
    setDone(null);
    setProblem(null);
    setConfirmValid(false);
  };

  const SERVER_DOWN = 'Não foi possível falar com o servidor. Tente de novo em instantes.';

  const check = (k: ImportKind, content: string) =>
    start(async () => {
      try {
        const r = await previewImport(k, content);
        if (r.ok) setPreview(r);
        else setProblem((r as ActionError).message);
      } catch {
        setProblem(SERVER_DOWN);
      }
    });

  const onKind = (v: string) => {
    const k = v as ImportKind;
    setKind(k);
    reset();
    if (text !== null) check(k, text);
  };

  const onFile = async (file: File | undefined) => {
    reset();
    setText(null);
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      setProblem('Arquivo maior que 10 MB.');
      return;
    }
    const content = decodeCsvBytes(new Uint8Array(await file.arrayBuffer()));
    setFileName(file.name);
    setText(content);
    check(kind, content);
  };

  const onImport = (onlyValid: boolean) =>
    text !== null &&
    start(async () => {
      try {
        const r = await runImport(kind, text, onlyValid);
        if (r.ok) {
          setDone(r as ImportDone);
          setPreview(null);
          setText(null);
          if (fileRef.current) fileRef.current.value = '';
        } else setProblem((r as ActionError).message);
      } catch {
        setProblem(SERVER_DOWN);
      }
    });

  const previewColumns: Column<Record<string, string>>[] = (preview?.columns ?? []).map((c) => ({
    key: c,
    header: c,
    numeric: c === 'linha',
  }));

  return (
    <div className={styles.grid}>
      <Card title="Arquivo" subtitle="CSV com ; ou , · decimal com vírgula · datas dd/mm/aaaa hh:mm (Brasília) · até 10 MB">
        <div className={styles.controls}>
          <Select label="Tipo de arquivo" value={kind} onChange={onKind} options={IMPORT_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
          <label className={styles.file} htmlFor={fileId}>
            Arquivo CSV
            <input id={fileId} ref={fileRef} type="file" accept=".csv,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
          <a className={`${controls.button} ${styles.link}`} href={`/admin/importar/modelo/${kind}`} download>
            Baixar modelo
          </a>
        </div>
      </Card>

      <div role="status" aria-live="polite" className={styles.grid}>
        {pending ? <p className={styles.hint}>Validando…</p> : null}
        {problem ? (
          <p className={styles.message}>
            <Pill tone="bad">Erro</Pill> {problem}
          </p>
        ) : null}
        {done ? (
          <p className={styles.message}>
            <Pill tone="good">Concluído</Pill> {plural(done.rows, 'linha importada', 'linhas importadas')}
            {done.skipped ? ` · ${plural(done.skipped, 'linha descartada', 'linhas descartadas')} por erro` : ''}.
          </p>
        ) : null}
      </div>

      {preview ? (
        <>
          <Card title="Resultado da validação" subtitle={fileName}>
            <div className={styles.grid}>
              <p className={styles.summary}>
                <span>{plural(preview.total, 'linha', 'linhas')}</span>
                <Pill tone={preview.errorCount ? 'bad' : 'good'}>{plural(preview.errorCount, 'erro', 'erros')}</Pill>
                <span>{plural(preview.validCount, 'linha válida', 'linhas válidas')}</span>
              </p>
              {preview.ignoredColumns.length ? (
                <p className={styles.hint}>Colunas ignoradas (não fazem parte do modelo): {preview.ignoredColumns.join(', ')}.</p>
              ) : null}
              <div className={styles.controls}>
                <button type="button" className={styles.primary} disabled={pending || preview.errorCount > 0 || !preview.validCount} onClick={() => onImport(false)}>
                  Importar
                </button>
                {preview.errorCount > 0 && preview.validCount > 0 ? (
                  <>
                    <label className={styles.confirm}>
                      <input type="checkbox" checked={confirmValid} onChange={(e) => setConfirmValid(e.target.checked)} />
                      Importar só as {plural(preview.validCount, 'linha válida', 'linhas válidas')} e descartar as que têm erro
                    </label>
                    <button type="button" className={controls.button} disabled={pending || !confirmValid} onClick={() => onImport(true)}>
                      Importar válidas
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          </Card>

          {preview.errors.length ? (
            <Card
              title="Erros por linha"
              {...(preview.errorCount > preview.errors.length ? { subtitle: `Mostrando os primeiros ${preview.errors.length} de ${preview.errorCount}` } : {})}
            >
              <Table caption="Erros por linha" captionHidden columns={ERROR_COLUMNS} rows={preview.errors} rowKey={(e) => `${e.line}-${e.column ?? ''}-${e.message}`} />
            </Card>
          ) : null}

          <Card title="Pré-visualização" subtitle="Primeiras 20 linhas, já convertidas">
            <Table caption="Pré-visualização do arquivo" captionHidden columns={previewColumns} rows={preview.preview} rowKey={(r) => r.linha ?? ''} emptyMessage="O arquivo não tem linhas de dados." />
          </Card>
        </>
      ) : null}
    </div>
  );
}
