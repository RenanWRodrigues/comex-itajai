// pnpm bootstrap:prod — first load of a staging/production database (src/jobs/bootstrap.ts): migrations (with the
// destructive lock), ports/routes, Comex Stat 36 months, ANTAQ 2 years (postponed), PTAX 3 years. Idempotent.
// Needs network (public APIs) and DATABASE_URL in the environment; takes several minutes (Comex Stat asks 10 s
// after each 429). Exit code 1 if any source failed — run it again, it resumes from what is stored.
import { bootstrap } from '../src/jobs/bootstrap';
import { createLogger } from '../src/lib/log';
import { main, openDb } from './_db';

const LABEL = { ok: 'ok', error: 'ERRO', skipped: 'pulada' } as const;

void main(async () => {
  const { handle, target } = openDb();
  try {
    console.log(`Primeira carga em ${target}…`);
    const r = await bootstrap(handle, { log: createLogger(), allow: process.env.ALLOW_DESTRUCTIVE_MIGRATIONS ?? '' });
    console.log(`Migrações: ${r.migrations.length ? r.migrations.join(', ') : 'em dia'}. Portos e rotas: ok.`);
    for (const s of r.sources) console.log(`  ${s.source.padEnd(10)} ${LABEL[s.status].padEnd(7)} ${s.rows} linhas${s.message ? ` — ${s.message}` : ''}`);
    if (r.sources.some((s) => s.status === 'error')) process.exitCode = 1;
  } finally {
    await handle.close();
  }
});
