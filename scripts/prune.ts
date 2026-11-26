// pnpm db:prune [--dry-run] [--today=aaaa-mm-dd]
// Deletes operational data older than DATA_RETENTION_MONTHS (default 60). Use --dry-run to only count.
import { todayLocal } from '../src/domain/time';
import { prune, retentionMonths } from '../src/jobs/prune';
import { arg, main, openDb } from './_db';

void main(async () => {
  const { handle, target } = openDb();
  try {
    const months = retentionMonths();
    const r = await prune(handle.db, { today: arg('today') ?? todayLocal(), months, dryRun: arg('dry-run') === 'true' });
    const verb = r.dryRun ? 'seriam removidos' : 'removidos';
    console.log(
      `Retenção de ${months} meses (antes de ${r.cutoff}) em ${target}: ${verb} ${r.shipments} embarques, ` +
        `${r.orphan_containers} contêineres e ${r.orphan_declarations} declarações sem embarque, ${r.ingestion_runs} execuções de ingestão.`,
    );
  } finally {
    await handle.close();
  }
});
