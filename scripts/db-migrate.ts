// pnpm db:migrate — applies drizzle/ migrations to DATABASE_URL (default: local PGlite in .data/dev).
import { runMigrations } from '../src/db/migrate';
import { main, openDb } from './_db';

void main(async () => {
  const { handle, target } = openDb();
  try {
    await runMigrations(handle);
    console.log(`Migrações aplicadas em ${target}.`);
  } finally {
    await handle.close();
  }
});
