/**
 * Ingestion sources run by `pnpm ingest --source=<fonte>|all` (GitHub Actions cron, ADR 0003).
 * Each connector registers its job here when it is built; until then the source is listed as pending
 * with the prompt that delivers it, so `pnpm ingest` explains instead of failing silently.
 */
import type { Db } from '@/db/client';
import type { Logger } from '@/lib/log';

export const SOURCE_IDS = ['comexstat', 'antaq', 'bcb', 'siscomex'] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

/** Rule violation found while ingesting; becomes a row of data_quality_issues. */
export type QualityIssue = { entity: string; entity_key?: string; rule: string; message: string };

export type JobContext = { db: Db; log: Logger; now: Date; signal?: AbortSignal };
export type JobResult = { rows: number; issues?: QualityIssue[] };

export type SourceJob =
  | { id: SourceId; name: string; available: true; run: (ctx: JobContext) => Promise<JobResult> }
  | { id: SourceId; name: string; available: false; prompt: string };

export type Registry = Record<SourceId, SourceJob>;

export const registry: Registry = {
  comexstat: { id: 'comexstat', name: 'Comex Stat (MDIC)', available: false, prompt: '07' },
  antaq: { id: 'antaq', name: 'ANTAQ — Estatístico Aquaviário', available: false, prompt: '08' },
  bcb: { id: 'bcb', name: 'Banco Central (PTAX e SGS)', available: false, prompt: '09' },
  siscomex: { id: 'siscomex', name: 'Portal Único Siscomex', available: false, prompt: '10' },
};

export function isSourceId(s: string): s is SourceId {
  return (SOURCE_IDS as readonly string[]).includes(s);
}
