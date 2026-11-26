// `pnpm db:generate` turns src/db/schema.ts into SQL migrations in drizzle/ (no database needed).
// Migrations are applied by `pnpm db:migrate` (scripts/db-migrate.ts), which works for PGlite and Postgres.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  strict: true,
});
