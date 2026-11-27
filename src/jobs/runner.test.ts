import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { desc, eq } from 'drizzle-orm';
import { createTestDb, type TestDb } from '@/db/testing';
import { data_quality_issues, ingestion_runs } from '@/db/schema';
import { createLogger } from '@/lib/log';
import { registry, type Registry, type SourceJob } from './registry';

import { runAll, runIngest, STALE_AFTER_MS } from './runner';

it('o registro real já tem o Comex Stat disponível', () => expect(registry.comexstat.available).toBe(true));

const NOW = new Date('2026-11-24T15:00:00Z');
let db: TestDb;
beforeEach(async () => {
  db = await createTestDb();
});
afterEach(() => db.$client.close());

/** Test registry: never the real one (it would call real APIs). Only bcb runs, with the given job. */
const pending: Registry = {
  comexstat: { id: 'comexstat', name: 'Comex Stat (MDIC)', available: false, prompt: '07' },
  antaq: { id: 'antaq', name: 'ANTAQ — Estatístico Aquaviário', available: false, prompt: '08' },
  bcb: { id: 'bcb', name: 'Banco Central', available: false, prompt: '09' },
  siscomex: { id: 'siscomex', name: 'Portal Único Siscomex', available: false, prompt: '10' },
};
const withJob = (job: Omit<Extract<SourceJob, { available: true }>, 'id' | 'name' | 'available'>): Registry => ({
  ...pending,
  bcb: { id: 'bcb', name: 'Banco Central', available: true, ...job },
});
const lastRun = async () => (await db.select().from(ingestion_runs).orderBy(desc(ingestion_runs.started_at)))[0]!;

describe('runIngest', () => {
  it('registra início, fim, linhas e status ok, com os alertas de qualidade mascarados', async () => {
    const reg = withJob({
      run: async (ctx) => {
        expect(ctx.now).toEqual(NOW);
        return {
          rows: 42,
          issues: [{ entity: 'fx_rate', entity_key: '12.345.678/0001-90', rule: 'sem_cotacao', message: 'sem PTAX para o CNPJ 12.345.678/0001-90' }],
        };
      },
    });
    const r = await runIngest(db, 'bcb', { registry: reg, now: () => NOW, actor: 'renan@exemplo.com' });
    expect(r).toMatchObject({ source: 'bcb', status: 'ok', rows: 42, issues: 1 });
    expect(await lastRun()).toMatchObject({ id: r.runId, source: 'bcb', status: 'ok', rows: 42, actor: 'renan@exemplo.com', error: null });
    const [issue] = await db.select().from(data_quality_issues).where(eq(data_quality_issues.run_id, r.runId!));
    expect(issue).toMatchObject({ source: 'bcb', entity: 'fx_rate', entity_key: '[cnpj]', rule: 'sem_cotacao', message: 'sem PTAX para o CNPJ [cnpj]' });
  });

  it('em erro grava status error com a mensagem mascarada e sem os parâmetros da consulta', async () => {
    const lines: string[] = [];
    const reg = withJob({
      run: async () => {
        throw Object.assign(new Error('Failed query: insert ... params: 12345678000190,Bearer xyz'), {
          cause: new Error('duplicate key para DUIMP 26BR00001234567'),
        });
      },
    });
    const r = await runIngest(db, 'bcb', { registry: reg, now: () => NOW, log: createLogger({ level: 'debug', sink: (l) => lines.push(l) }) });
    expect(r).toMatchObject({ status: 'error', message: 'duplicate key para DUIMP [declaração]' });
    expect(await lastRun()).toMatchObject({ status: 'error', error: 'duplicate key para DUIMP [declaração]' });
    expect(lines.join('\n')).not.toMatch(/26BR0000|12345678000190|xyz/);
    const plain = withJob({ run: async () => Promise.reject(new Error('x'.repeat(900))) });
    expect((await runIngest(db, 'bcb', { registry: plain, now: () => NOW })).message).toHaveLength(500);
  });

  it('fonte sem conector é pulada com explicação e não grava execução', async () => {
    const r = await runIngest(db, 'antaq', { registry: pending, now: () => NOW });
    expect(r).toEqual({ source: 'antaq', status: 'skipped', rows: 0, issues: 0, message: 'A fonte ANTAQ — Estatístico Aquaviário ainda não tem conector (chega no prompt 08).' });
    const blocked = await runIngest(db, 'antaq', { now: () => NOW }); // real registry: blocked, explains why
    expect(blocked.message).toMatch(/fora do ar desde 23\/06\/2026/);
    expect(await db.select().from(ingestion_runs)).toEqual([]);
  });

  it('não roda duas vezes ao mesmo tempo e fecha execução travada antiga', async () => {
    let calls = 0;
    const reg = withJob({ run: async () => (calls++, { rows: 1 }) });
    await db.insert(ingestion_runs).values({ source: 'bcb', started_at: new Date(NOW.getTime() - 60_000) });
    expect(await runIngest(db, 'bcb', { registry: reg, now: () => NOW })).toMatchObject({ status: 'skipped', message: expect.stringMatching(/em andamento/) });
    expect(calls).toBe(0);

    await db.delete(ingestion_runs);
    await db.insert(ingestion_runs).values({ source: 'bcb', started_at: new Date(NOW.getTime() - STALE_AFTER_MS - 1) });
    expect(await runIngest(db, 'bcb', { registry: reg, now: () => NOW })).toMatchObject({ status: 'ok' });
    const runs = await db.select().from(ingestion_runs).orderBy(ingestion_runs.started_at);
    expect(runs.map((x) => [x.status, x.error])).toEqual([
      ['error', 'Execução interrompida (sem fim registrado).'],
      ['ok', null],
    ]);
    // Another source running does not block this one.
    await db.insert(ingestion_runs).values({ source: 'antaq', started_at: NOW });
    expect((await runIngest(db, 'bcb', { registry: reg, now: () => new Date(NOW.getTime() + 1000) })).status).toBe('ok');
  });

  it('runAll passa por todas as fontes, na ordem', async () => {
    const reg = withJob({ run: async () => ({ rows: 3 }) });
    const all = await runAll(db, { registry: reg, now: () => NOW });
    expect(all.map((r) => [r.source, r.status])).toEqual([
      ['comexstat', 'skipped'],
      ['antaq', 'skipped'],
      ['bcb', 'ok'],
      ['siscomex', 'skipped'],
    ]);
  });
});
