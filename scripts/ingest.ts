// pnpm ingest --source=comexstat|antaq|bcb|siscomex|all [--actor=cron] [--force]
// Runs the ingestion jobs (src/jobs/registry.ts) and records each run in ingestion_runs. Exit code 1 if any failed.
import { isSourceId, SOURCE_IDS } from '../src/jobs/registry';
import { runAll, runIngest, type RunSummary } from '../src/jobs/runner';
import { arg, main, openDb } from './_db';

const LABEL: Record<RunSummary['status'], string> = { ok: 'ok', error: 'ERRO', skipped: 'pulada' };

void main(async () => {
  const source = arg('source');
  if (!source || (source !== 'all' && !isSourceId(source))) {
    throw new Error(`informe --source=${[...SOURCE_IDS, 'all'].join('|')}`);
  }
  const { handle, target } = openDb();
  try {
    const opts = { actor: arg('actor') ?? 'cron', force: arg('force') === 'true' };
    const results = source === 'all' ? await runAll(handle.db, opts) : [await runIngest(handle.db, source, opts)];
    console.log(`Ingestão em ${target}:`);
    for (const r of results) {
      console.log(`  ${r.source.padEnd(10)} ${LABEL[r.status].padEnd(7)} ${r.rows} linhas, ${r.issues} alertas de qualidade${r.message ? ` — ${r.message}` : ''}`);
    }
    if (results.some((r) => r.status === 'error')) process.exitCode = 1;
  } finally {
    await handle.close();
  }
});
