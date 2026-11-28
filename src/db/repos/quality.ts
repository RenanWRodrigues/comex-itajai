/**
 * data_quality_issues of the periodic quality check (source 'quality'). Each run SYNCS the open issues: an issue
 * still found stays open (message updated), a new one is opened, and an open one no longer found is resolved — so the
 * same problem is not inserted again every hour. Issues recorded by ingestions (other sources) are left alone.
 */
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../client';
import { data_quality_issues as dq } from '../schema';

export type QualityRow = { rule: string; severity: 'error' | 'warning' | 'info'; entity: string; ref: string; message: string };
export type SyncResult = { opened: number; kept: number; resolved: number };

const key = (r: { rule: string; entity: string; entity_key: string | null }) => `${r.rule}|${r.entity}|${r.entity_key ?? ''}`;

export function qualityRepo(db: Db, source = 'quality') {
  return {
    async open() {
      return db.select().from(dq).where(and(eq(dq.source, source), isNull(dq.resolved_at))).orderBy(dq.detected_at);
    },

    async sync(issues: readonly QualityRow[], runId: string | null, now: Date): Promise<SyncResult> {
      return db.transaction(async (tx) => {
        const open = await tx.select().from(dq).where(and(eq(dq.source, source), isNull(dq.resolved_at)));
        const openByKey = new Map(open.map((o) => [key(o), o]));
        const seen = new Set<string>();
        let opened = 0;
        let kept = 0;
        for (const i of issues) {
          const k = key({ rule: i.rule, entity: i.entity, entity_key: i.ref });
          if (seen.has(k)) continue;
          seen.add(k);
          const existing = openByKey.get(k);
          if (existing) {
            kept++;
            if (existing.message !== i.message || existing.severity !== i.severity) {
              await tx.update(dq).set({ message: i.message, severity: i.severity }).where(eq(dq.id, existing.id));
            }
          } else {
            opened++;
            await tx.insert(dq).values({ run_id: runId, source, entity: i.entity, entity_key: i.ref, rule: i.rule, severity: i.severity, message: i.message, detected_at: now });
          }
        }
        let resolved = 0;
        for (const [k, o] of openByKey) {
          if (seen.has(k)) continue;
          resolved++;
          await tx.update(dq).set({ resolved_at: now }).where(eq(dq.id, o.id));
        }
        return { opened, kept, resolved };
      });
    },
  };
}
