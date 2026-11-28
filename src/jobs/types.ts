/** Types shared by the job registry, the runner and each source's ingestion (kept apart to avoid import cycles). */
import type { Db } from '@/db/client';
import type { Logger } from '@/lib/log';

export const SOURCE_IDS = ['comexstat', 'antaq', 'bcb', 'siscomex'] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

/** Rule violation found while ingesting; becomes a row of data_quality_issues. */
export type QualityIssue = { entity: string; entity_key?: string; rule: string; message: string };

/** `force`: run even when the source says nothing changed (CLI --force). */
export type JobContext = { db: Db; log: Logger; now: Date; signal?: AbortSignal; force?: boolean };
export type JobResult = { rows: number; issues?: QualityIssue[] };
