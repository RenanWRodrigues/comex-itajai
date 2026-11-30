// pnpm job:quality | job:alerts | job:freshness | job:ops   (scheduled in .github/workflows/ingest.yml)
// quality: data-quality rules + source freshness → data_quality_issues; alerts: free-time alerts (e-mail/Teams);
// freshness: prints the freshness of each source (exit 1 if any is late); ops: 2 failures in a row / past-SLA alerts to
// Teams (src/jobs/ops.ts). Exit code 1 on failure.
import { runAlerts } from '../src/jobs/alerts';
import { freshnessAll } from '../src/jobs/freshness';
import { runOpsAlerts } from '../src/jobs/ops';
import { defaultFreshSources, runQuality } from '../src/jobs/quality/run';
import { arg, main, openDb } from './_db';

void main(async () => {
  const job = arg('job');
  const { handle, target } = openDb();
  try {
    if (job === 'quality') {
      const r = await runQuality(handle.db);
      console.log(`Qualidade em ${target}: ${r.issues.length} problema(s) — ${r.opened} novo(s), ${r.kept} mantido(s), ${r.resolved} resolvido(s).`);
    } else if (job === 'alerts') {
      const r = await runAlerts(handle.db);
      console.log(`Alertas em ${target}: ${r.atRisk} contêiner(es) em risco, ${r.messages} mensagem(ns) enviada(s), ${r.failed} falha(s).`);
      if (r.failed) process.exitCode = 1;
    } else if (job === 'freshness') {
      const rows = await freshnessAll(handle.db, new Date().toISOString(), defaultFreshSources());
      for (const f of rows) console.log(`  ${f.source.padEnd(10)} ${f.status.padEnd(6)} ${f.message}`);
      if (rows.some((f) => f.status !== 'ok')) process.exitCode = 1;
    } else if (job === 'ops') {
      const r = await runOpsAlerts(handle.db);
      console.log(`Operação em ${target}: ${r.alerts.length} alerta(s), ${r.sent} enviado(s) ao Teams, ${r.failed} falha(s).`);
      if (r.failed) process.exitCode = 1;
    } else {
      throw new Error('informe --job=quality|alerts|freshness|ops');
    }
  } finally {
    await handle.close();
  }
});
