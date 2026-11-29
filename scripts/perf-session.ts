// Prepares the database of the Lighthouse run (scripts/lhci.mjs): migrations, the deterministic simulation and a
// viewer session created straight in the `sessions` table. Prints ONLY the session token (stdout), which lhci sends
// as a cookie. PGlite only: it never touches a Postgres, and production keeps no login shortcut — the session exists
// only in this throwaway database (.data/lhci).
import { todayLocal } from '../src/domain/time';
import { runMigrations } from '../src/db/migrate';
import { sessionsRepo } from '../src/db/repos/sessions';
import { seedSimulated } from '../src/db/seed';
import { main, openDb } from './_db';

void main(async () => {
  const { handle } = openDb();
  try {
    if (handle.kind !== 'pglite') throw new Error('perf-session só roda em PGlite (DATABASE_URL=pglite://.data/lhci).');
    await runMigrations(handle);
    await seedSimulated(handle.db, { today: todayLocal() });
    const { token } = await sessionsRepo(handle.db).createSession('lighthouse@exemplo.dev', 'viewer', 1);
    process.stdout.write(token);
  } finally {
    await handle.close();
  }
});
