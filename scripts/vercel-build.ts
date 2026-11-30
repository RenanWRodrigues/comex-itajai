// Vercel build command (vercel.json → `pnpm vercel-build`). Order matters:
// 1. validate the environment (src/lib/env.ts) — a missing variable fails the deploy here, not at the first request;
// 2. `next build` — a broken build never touches the database;
// 3. migrations behind the destructive lock, plus the simulation on an empty preview database (src/db/deploy.ts).
// Outside Vercel (no VERCEL_ENV/APP_ENV) it is just `next build`. DATABASE_URL is never printed.
import { spawnSync } from 'node:child_process';
import { prepareDeployedDb } from '../src/db/deploy';
import { todayLocal } from '../src/domain/time';
import { assertEnv } from '../src/lib/env';
import { main, openDb } from './_db';

void main(async () => {
  const env = assertEnv();
  console.log(`Ambiente: ${env.appEnv}.`);

  const build = spawnSync('pnpm', ['exec', 'next', 'build'], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (build.status !== 0) throw new Error(`next build saiu com código ${build.status ?? 'desconhecido'}.`);

  if (env.appEnv === 'development') return;
  const { handle, target } = openDb();
  try {
    const r = await prepareDeployedDb(handle, env.appEnv, { today: todayLocal(), allow: process.env.ALLOW_DESTRUCTIVE_MIGRATIONS ?? '' });
    console.log(`${target}: ${r.applied.length ? `migrações aplicadas (${r.applied.join(', ')})` : 'migrações em dia'}${r.seeded ? '; dados simulados carregados (preview)' : ''}.`);
  } finally {
    await handle.close();
  }
});
