/**
 * Ingestion sources run by `pnpm ingest --source=<fonte>|all` (GitHub Actions cron, ADR 0003).
 * Each connector registers its job here when it is built; until then the source is listed as pending
 * with the prompt that delivers it, so `pnpm ingest` explains instead of failing silently.
 */
import { ingestBcb } from './bcb';
import { ingestComexStat } from './comexstat';
import { ingestSiscomex } from './siscomex';
import { SOURCE_IDS, type JobContext, type JobResult, type SourceId } from './types';

export { SOURCE_IDS };
export type { JobContext, JobResult, QualityIssue, SourceId } from './types';

export type SourceJob =
  | { id: SourceId; name: string; available: true; run: (ctx: JobContext) => Promise<JobResult> }
  | { id: SourceId; name: string; available: false; prompt: string; /** Why it is still pending (pt-BR), when not just "not built yet". */ blocked?: string };

export type Registry = Record<SourceId, SourceJob>;

export const registry: Registry = {
  comexstat: {
    id: 'comexstat',
    name: 'Comex Stat (MDIC)',
    available: true,
    run: (ctx) => ingestComexStat(ctx.db, { log: ctx.log, ...(ctx.force ? { force: true } : {}) }),
  },
  antaq: {
    id: 'antaq',
    name: 'ANTAQ — Estatístico Aquaviário',
    available: false,
    prompt: '08',
    blocked: 'o download da base da ANTAQ está fora do ar desde 23/06/2026 (docs/DATA_SOURCES.md §2)',
  },
  bcb: { id: 'bcb', name: 'Banco Central (PTAX e SGS)', available: true, run: (ctx) => ingestBcb(ctx.db, { log: ctx.log }) },
  siscomex: { id: 'siscomex', name: 'Portal Único Siscomex', available: true, run: (ctx) => ingestSiscomex(ctx.db, { log: ctx.log }) },
};

export function isSourceId(s: string): s is SourceId {
  return (SOURCE_IDS as readonly string[]).includes(s);
}
