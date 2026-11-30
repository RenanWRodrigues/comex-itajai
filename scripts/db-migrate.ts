// pnpm db:migrate — applies drizzle/ migrations to DATABASE_URL (default: local PGlite in .data/dev).
// On Postgres (staging/production) a destructive pending migration stops here unless its tag is listed in
// ALLOW_DESTRUCTIVE_MIGRATIONS (src/db/migrationGuard.ts, docs/RUNBOOK.md §5). Local PGlite is not locked.
import { guardedMigrate } from '../src/db/migrationGuard';
import { runMigrations } from '../src/db/migrate';
import { main, openDb } from './_db';

void main(async () => {
  const { handle, target } = openDb();
  try {
    if (handle.kind === 'pglite') {
      await runMigrations(handle);
      console.log(`Migrações aplicadas em ${target}.`);
      return;
    }
    const { applied } = await guardedMigrate(handle, { allow: process.env.ALLOW_DESTRUCTIVE_MIGRATIONS ?? '' });
    console.log(applied.length ? `Migrações aplicadas em ${target}: ${applied.join(', ')}.` : `${target} já estava em dia.`);
  } finally {
    await handle.close();
  }
});
