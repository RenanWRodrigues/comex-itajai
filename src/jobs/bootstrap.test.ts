import { afterEach, describe, expect, it } from 'vitest';
import { count, eq } from 'drizzle-orm';
import { createDb, type DbHandle } from '@/db/client';
import { carriers, ingestion_runs, ports, routes, shipments } from '@/db/schema';
import { bootstrap, HISTORY, yearsBefore } from './bootstrap';
import type { JobResult } from './types';

let h: DbHandle | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

/** Fake ingestions that record the options they got (no network in tests). */
function fakes() {
  const calls: { source: string; since: string | undefined; force?: boolean }[] = [];
  return {
    calls,
    ingest: {
      comexstat: async (_db: unknown, o: { since?: string; force?: boolean }): Promise<JobResult> => {
        calls.push({ source: 'comexstat', since: o.since, ...(o.force ? { force: true } : {}) });
        return { rows: 10, issues: [] };
      },
      bcb: async (_db: unknown, o: { since?: string }): Promise<JobResult> => {
        calls.push({ source: 'bcb', since: o.since });
        return { rows: 5, issues: [] };
      },
    },
  };
}

const n = async (t: typeof ports | typeof routes | typeof carriers | typeof shipments) => (await h!.db.select({ n: count() }).from(t))[0]!.n;

describe('bootstrap (primeira carga de staging/produção)', () => {
  it('migra, grava portos e rotas reais e busca o histórico de cada fonte', async () => {
    h = createDb('pglite://memory');
    const f = fakes();
    const r = await bootstrap(h, { now: new Date('2026-11-30T12:00:00-03:00'), ingest: f.ingest });

    expect(r.migrations.length).toBeGreaterThan(0);
    expect(await n(ports)).toBeGreaterThan(0);
    expect(await n(routes)).toBeGreaterThan(0);
    // Generic simulated carriers and any simulated operation stay out.
    expect(await n(carriers)).toBe(0);
    expect(await n(shipments)).toBe(0);

    expect(f.calls).toEqual([
      { source: 'comexstat', since: '2023-12', force: true }, // 36 months up to Nov 2026
      { source: 'bcb', since: '2023-11-30' }, // 3 years
    ]);
    expect(r.sources.map((s) => [s.source, s.status])).toEqual([
      ['comexstat', 'ok'],
      ['antaq', 'skipped'], // connector postponed (prompt 08)
      ['bcb', 'ok'],
    ]);
    const runs = await h.db.select({ source: ingestion_runs.source, actor: ingestion_runs.actor }).from(ingestion_runs).where(eq(ingestion_runs.status, 'ok'));
    expect(runs).toEqual(expect.arrayContaining([{ source: 'comexstat', actor: 'bootstrap' }, { source: 'bcb', actor: 'bootstrap' }]));
  });

  it('é idempotente: rodar de novo não duplica nada', async () => {
    h = createDb('pglite://memory');
    await bootstrap(h, { now: new Date('2026-11-30T12:00:00-03:00'), ingest: fakes().ingest });
    const before = [await n(ports), await n(routes)];
    const again = await bootstrap(h, { now: new Date('2026-11-30T12:00:00-03:00'), ingest: fakes().ingest });
    expect(again.migrations).toEqual([]);
    expect([await n(ports), await n(routes)]).toEqual(before);
  });

  it('falha de uma fonte não impede as outras e aparece no resumo', async () => {
    h = createDb('pglite://memory');
    const f = fakes();
    const r = await bootstrap(h, {
      now: new Date('2026-11-30T12:00:00-03:00'),
      ingest: { ...f.ingest, comexstat: async () => Promise.reject(new Error('HTTP 503')) },
    });
    expect(r.sources.find((s) => s.source === 'comexstat')).toMatchObject({ status: 'error', message: expect.stringMatching(/503/) });
    expect(r.sources.find((s) => s.source === 'bcb')?.status).toBe('ok');
  });

  it('janelas documentadas', () => {
    expect(HISTORY).toEqual({ comexstatMonths: 36, antaqYears: 2, ptaxYears: 3 });
  });

  it('3 anos antes de 29/02 cai em 28/02 quando o ano não é bissexto', () => {
    expect(yearsBefore('2028-02-29', 3)).toBe('2025-02-28');
    expect(yearsBefore('2028-02-29', 4)).toBe('2024-02-29');
    expect(yearsBefore('2026-11-30', 3)).toBe('2023-11-30');
  });
});
