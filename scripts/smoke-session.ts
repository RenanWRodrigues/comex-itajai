// pnpm -s smoke:session [--days=90] — opens a VIEWER session (smoke@exemplo.dev, read only) in DATABASE_URL for the
// post-deploy smoke test (e2e/staging.smoke.spec.ts): the development login is off on Vercel, so the test needs a real
// session. Prints ONLY the token on stdout, to be piped straight into a secret without showing it:
//   pnpm -s smoke:session | gh secret set SMOKE_SESSION_TOKEN --env staging
// Rotate by running it again; revoke by deleting the user's rows from `sessions` (docs/RUNBOOK.md §6).
import { sessionsRepo } from '../src/db/repos/sessions';
import { arg, main, openDb } from './_db';

void main(async () => {
  const days = Number(arg('days') ?? 90);
  if (!Number.isInteger(days) || days < 1 || days > 180) throw new Error('--days deve ser um inteiro entre 1 e 180.');
  const { handle, target } = openDb();
  try {
    const { token, expires } = await sessionsRepo(handle.db).createSession('smoke@exemplo.dev', 'viewer', days);
    console.error(`Sessão de leitura do smoke em ${target}, válida até ${expires.toISOString().slice(0, 10)}.`);
    process.stdout.write(token);
  } finally {
    await handle.close();
  }
});
