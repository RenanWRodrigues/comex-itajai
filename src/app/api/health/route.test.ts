import { describe, expect, it } from 'vitest';
import { ingestion_runs } from '@/db/schema';
import { seedSimulated } from '@/db/seed';
import { withTestDb } from '@/db/testing';
import { todayLocal } from '@/domain/time';
import { installBrokenDb } from '../_lib/testing';
import { GET, type HealthResponse } from './route';

it('não expõe dados sensíveis', async () =>
  withTestDb(async (db) => {
    await seedSimulated(db, { today: todayLocal(), count: 20 });
    const b = await (await GET()).text();
    expect(b).not.toMatch(/token|cnpj|password|senha|postgres|pglite|@/i);
    expect(b).not.toMatch(/BK-|[A-Z]{4}\d{7}/); // no booking or container numbers
  }));

describe('/api/health', () => {
  it('banco ok e frescor por fonte, sem sessão e sem cache', async () =>
    withTestDb(async (db) => {
      await db.insert(ingestion_runs).values({ source: 'bcb', status: 'ok', finished_at: new Date() });
      const res = await GET();
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const b = (await res.json()) as HealthResponse;
      expect(b.db).toBe('ok');
      expect(b.status).toBe('degraded'); // Comex Stat and CSV never ran
      expect(b.sources.map((s) => [s.source, s.status])).toEqual([
        ['bcb', 'ok'],
        ['comexstat', 'never'],
        ['csv', 'never'],
      ]);
      expect(b.sources[0]).toMatchObject({ name: 'Banco Central (PTAX)', sla: '1 dia útil' });
    }));

  it('todas em dia → ok', async () =>
    withTestDb(async (db) => {
      await db.insert(ingestion_runs).values(['bcb', 'comexstat', 'csv'].map((source) => ({ source, status: 'ok' as const, finished_at: new Date() })));
      expect(((await (await GET()).json()) as HealthResponse).status).toBe('ok');
    }));

  it('banco fora do ar → 503 sem a mensagem do erro', async () => {
    const restore = installBrokenDb('password authentication failed for user "admin"');
    try {
      const res = await GET();
      expect(res.status).toBe(503);
      const text = await res.text();
      expect(JSON.parse(text)).toMatchObject({ status: 'down', db: 'down', sources: [] });
      expect(text).not.toMatch(/password|admin/);
    } finally {
      restore();
    }
  });
});
