/**
 * Portal Único ingestion (prompt 10; skill siscomex; ADR 0004). Updates the company's DUIMPs that are not cleared
 * yet or were touched in the last 72 h: current version → general data → customs_declarations.
 * - SISCOMEX_ENABLED=false (default): the simulated Portal (fake.ts), same code path, rows marked 'sim';
 * - enabled: e-CNPJ certificate from the environment (only here, in the job), mTLS, AuthGate, serial queue.
 * Never run against the real Portal from Claude Code (blocked in .claude/settings.json): the user runs it.
 * A DUIMP the Portal does not know becomes a quality issue; a session refused twice aborts the run.
 */
import type { Db } from '@/db/client';
import { declarationsRepo } from '@/db/repos/declarations';
import { createSiscomexClient } from '@/connectors/siscomex/client';
import { loadCertificate, readSiscomexConfig } from '@/connectors/siscomex/config';
import { duimpPortal, type DuimpPortal } from '@/connectors/siscomex/endpoints';
import { createFakePortal, type KnownDuimp } from '@/connectors/siscomex/fake';
import { mapDuimp } from '@/connectors/siscomex/map';
import { createMtlsAgent, mtlsFetch } from '@/connectors/siscomex/mtls';
import { HttpError } from '@/lib/http/errors';
import { createLogger, type Logger } from '@/lib/log';
import type { JobResult, QualityIssue } from './types';

export type IngestSiscomexOpts = {
  env?: Record<string, string | undefined>;
  /** Injected in tests; otherwise real (enabled) or fake. */
  portal?: DuimpPortal;
  now?: () => number;
  log?: Logger;
  limit?: number;
};

export async function ingestSiscomex(db: Db, opts: IngestSiscomexOpts = {}): Promise<JobResult> {
  const env = opts.env ?? process.env;
  const cfg = readSiscomexConfig(env);
  const now = opts.now ?? Date.now;
  const log = (opts.log ?? createLogger()).child({ component: 'siscomex' });
  const repo = declarationsRepo(db);

  const since = new Date(now() - cfg.refreshHours * 3_600_000);
  const simulated = !cfg.enabled && !opts.portal;
  // Each mode only touches its own declarations: with the connector disabled (the default) a real DUIMP imported by
  // CSV must never get an invented channel or clearance; with it enabled, simulated numbers are never sent to the
  // real Portal.
  const pending = (await repo.forRefresh('DUIMP', since, opts.limit ?? 200)).filter((d) => (d.source === 'sim') === simulated);
  const known = new Map<string, KnownDuimp>(
    pending.map((d) => [d.number, { registered_at: d.registered_at, channel: d.channel, released_at: d.released_at }]),
  );

  const portal =
    opts.portal ??
    (cfg.enabled
      ? duimpPortal(
          createSiscomexClient({
            baseUrl: cfg.baseUrl,
            roleType: cfg.roleType,
            maxRpm: cfg.maxRpm,
            agent: createMtlsAgent(loadCertificate(env)),
            fetch: mtlsFetch,
            log,
          }),
        )
      : createFakePortal({ now, known }));
  log.info('siscomex.start', { mode: cfg.enabled ? 'real' : 'simulado', pending: pending.length });

  const issues: QualityIssue[] = [];
  let rows = 0;
  for (const d of pending) {
    try {
      const v = await portal.versaoVigente(d.number);
      const c = await portal.dadosGerais(d.number, v.versao);
      const row = mapDuimp(c, d, new Date(now()).toISOString());
      rows += await repo.upsert([{ ...row, number: d.number, shipment_id: d.shipment_id, source: simulated ? 'sim' : 'api' }]);
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        issues.push({ entity: 'customs_declarations', entity_key: d.number, rule: 'duimp_nao_encontrada', message: `DUIMP ${d.number} não encontrada no Portal Único.` });
        continue;
      }
      throw e; // auth refused twice, timeouts after retries, schema change: stop the run (runner records it masked)
    }
  }
  return { rows, issues };
}
