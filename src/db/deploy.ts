/**
 * What a deploy does to its database after `next build` (scripts/vercel-build.ts, docs/adr/0005-deploy.md):
 * - every deployed environment: pending migrations, behind the destructive-migration lock (migrationGuard.ts);
 * - preview (pull requests): an empty Neon branch also gets the deterministic simulation, so the PR can be reviewed
 *   with data — always marked "exemplo" (CLAUDE.md rule 6);
 * - staging/production: never simulated data. Their first load is `pnpm bootstrap:prod`.
 */
import type { AppEnv } from '@/lib/env';
import type { LocalDate } from '@/domain/types';
import type { DbHandle } from './client';
import { guardedMigrate } from './migrationGuard';
import { shipments } from './schema';
import { seedSimulated } from './seed';

export type DeployOpts = { today: LocalDate; allow?: string; /** Simulated shipments (tests use few). */ count?: number };

export async function prepareDeployedDb(h: DbHandle, appEnv: AppEnv, opts: DeployOpts): Promise<{ applied: string[]; seeded: boolean }> {
  const { applied } = await guardedMigrate(h, { allow: opts.allow ?? '' });
  if (appEnv !== 'preview') return { applied, seeded: false };
  const [any] = await h.db.select({ id: shipments.id }).from(shipments).limit(1);
  if (any) return { applied, seeded: false };
  await seedSimulated(h.db, { today: opts.today, ...(opts.count !== undefined ? { count: opts.count } : {}) });
  return { applied, seeded: true };
}
