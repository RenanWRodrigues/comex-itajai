// pnpm seed:sim [--today=aaaa-mm-dd] [--seed=20261124] [--allow-remote]
// Loads reference data + the deterministic simulation (source = 'sim'). Idempotent.
// Refuses a non-PGlite database unless --allow-remote, so simulated rows never land in production by accident.
import { todayLocal } from '../src/domain/time';
import { seedSimulated } from '../src/db/seed';
import { SIM_SEED } from '../src/db/seed/simulate';
import { arg, main, openDb } from './_db';

void main(async () => {
  const { handle, target } = openDb();
  try {
    if (handle.kind !== 'pglite' && arg('allow-remote') !== 'true') {
      throw new Error(`o destino é ${target}. Dados simulados só vão para um Postgres com --allow-remote.`);
    }
    const today = arg('today') ?? todayLocal();
    const seed = Number(arg('seed') ?? SIM_SEED);
    const s = await seedSimulated(handle.db, { seed, today });
    console.log(
      `Dados simulados (semente ${seed}, hoje ${today}) em ${target}: ${s.shipments} embarques, ${s.containers} contêineres, ` +
        `${s.declarations} declarações, ${s.events} eventos, ${s.invoices} faturas.`,
    );
  } finally {
    await handle.close();
  }
});
