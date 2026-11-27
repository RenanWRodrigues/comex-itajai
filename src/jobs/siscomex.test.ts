import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type TestDb } from '@/db/testing';
import { seedSimulated } from '@/db/seed';
import { declarationsRepo } from '@/db/repos/declarations';
import { customs_declarations } from '@/db/schema';
import { SiscomexAuthError } from '@/connectors/siscomex/auth';
import type { DuimpPortal } from '@/connectors/siscomex/endpoints';
import { HttpError } from '@/lib/http/errors';
import { ingestSiscomex } from './siscomex';

const TODAY = Date.parse('2026-11-24T15:00:00Z');
let db: TestDb;
beforeEach(async () => {
  db = await createTestDb();
  await seedSimulated(db, { today: '2026-11-24', count: 150 });
});
afterEach(() => db.$client.close());

const snapshot = async () =>
  (await db.select().from(customs_declarations).orderBy(customs_declarations.number)).map((d) => ({
    number: d.number,
    channel: d.channel,
    channel_at: d.channel_at?.toISOString() ?? null,
    released_at: d.released_at?.toISOString() ?? null,
    source: d.source,
  }));

describe('ingestSiscomex — modo simulado (padrão)', () => {
  it('atualiza só DUIMPs simuladas em aberto, sem contradizer o seed, e é idempotente', async () => {
    const before = await snapshot();
    const r = await ingestSiscomex(db, { env: {}, now: () => TODAY });
    expect(r.issues).toEqual([]);
    const after = await snapshot();
    expect(after).toHaveLength(before.length);
    for (const b of before) {
      const a = after.find((x) => x.number === b.number)!;
      // What the seed already knew is never changed.
      if (b.channel) expect(a.channel).toBe(b.channel);
      if (b.channel_at) expect(a.channel_at).toBe(b.channel_at);
      if (b.released_at) expect(a.released_at).toBe(b.released_at);
      expect(a.source).toBe('sim');
    }
    const again = await ingestSiscomex(db, { env: {}, now: () => TODAY });
    expect(await snapshot()).toEqual(after);
    expect(again.rows).toBe(r.rows);
  });

  it('com o tempo, DUIMPs em aberto ganham canal e desembaraço (observados na consulta)', async () => {
    const open = (await snapshot()).filter((d) => d.number.startsWith('SIM-DUIMP') && !d.released_at);
    expect(open.length).toBeGreaterThan(0);
    const later = TODAY + 40 * 86_400_000;
    await ingestSiscomex(db, { env: {}, now: () => later });
    const after = await snapshot();
    for (const o of open) {
      const a = after.find((x) => x.number === o.number)!;
      expect(a.channel).not.toBeNull();
      expect(a.released_at).not.toBeNull();
      if (!o.released_at) expect(a.released_at).toBe(new Date(later).toISOString());
    }
  });

  it('nunca toca uma DUIMP real importada por CSV', async () => {
    await declarationsRepo(db).upsert([
      { number: '26BR00001234567', kind: 'DUIMP', shipment_id: null, registered_at: '2026-11-20T12:00:00.000Z', channel: null, channel_at: null, released_at: null, source: 'csv' },
    ]);
    await ingestSiscomex(db, { env: {}, now: () => TODAY + 40 * 86_400_000 });
    const [real] = await db.select().from(customs_declarations).where(eq(customs_declarations.number, '26BR00001234567'));
    expect(real).toMatchObject({ channel: null, channel_at: null, released_at: null, source: 'csv' });
  });
});

describe('ingestSiscomex — portal real (dublê)', () => {
  const realDuimp = async () =>
    declarationsRepo(db).upsert([
      { number: '26BR00001234567', kind: 'DUIMP', shipment_id: null, registered_at: null, channel: null, channel_at: null, released_at: null, source: 'csv' },
      { number: '26BR00007654321', kind: 'DUIMP', shipment_id: null, registered_at: null, channel: null, channel_at: null, released_at: null, source: 'csv' },
    ]);

  it('consulta só as DUIMPs reais e grava registro, canal e desembaraço com source api', async () => {
    await realDuimp();
    const asked: string[] = [];
    const portal: DuimpPortal = {
      versaoVigente: async (numero) => (asked.push(numero), { numero, versao: '3' }),
      dadosGerais: async (numero, versao) => ({
        identificacao: { numero, versao, dataRegistro: '2026-11-20T09:00:00-0300' },
        situacao: { situacaoDuimp: 'DESEMBARACADA_CARGA_ENTREGUE' },
        resultadoAnaliseRisco: { canalConsolidado: 'AMARELO' },
      }),
    };
    const r = await ingestSiscomex(db, { env: {}, portal, now: () => TODAY });
    expect(asked.sort()).toEqual(['26BR00001234567', '26BR00007654321']); // never the SIM-DUIMP ones
    expect(r).toEqual({ rows: 2, issues: [] });
    const [d] = await db.select().from(customs_declarations).where(eq(customs_declarations.number, '26BR00001234567'));
    expect(d).toMatchObject({ channel: 'amarelo', source: 'api' });
    expect(d!.registered_at!.toISOString()).toBe('2026-11-20T12:00:00.000Z');
    expect(d!.released_at!.toISOString()).toBe(new Date(TODAY).toISOString());
  });

  it('DUIMP desconhecida no Portal vira alerta de qualidade; as outras seguem', async () => {
    await realDuimp();
    const portal: DuimpPortal = {
      versaoVigente: async (numero) => {
        if (numero.endsWith('4567')) throw new HttpError(404, '', `https://val/duimp/${numero}/versoes`, 1);
        return { numero, versao: '1' };
      },
      dadosGerais: async (numero, versao) => ({ identificacao: { numero, versao } }),
    };
    const r = await ingestSiscomex(db, { env: {}, portal, now: () => TODAY });
    expect(r.rows).toBe(1);
    expect(r.issues).toEqual([expect.objectContaining({ rule: 'duimp_nao_encontrada', entity_key: '26BR00001234567' })]);
  });

  it('sessão recusada interrompe a ingestão', async () => {
    await realDuimp();
    const portal: DuimpPortal = {
      versaoVigente: async () => {
        throw new SiscomexAuthError('Portal Único recusou a sessão duas vezes (HTTP 401); ingestão interrompida.');
      },
      dadosGerais: async () => ({ identificacao: { numero: 'x', versao: '1' } }),
    };
    await expect(ingestSiscomex(db, { env: {}, portal, now: () => TODAY })).rejects.toBeInstanceOf(SiscomexAuthError);
  });

  it('ligado sem certificado: erro claro antes de qualquer consulta', async () => {
    await realDuimp();
    await expect(ingestSiscomex(db, { env: { SISCOMEX_ENABLED: 'true' }, now: () => TODAY })).rejects.toThrow(
      /SISCOMEX_PFX_BASE64 e SISCOMEX_PFX_PASSWORD/,
    );
  });

  it('declarações desembaraçadas há mais de 72 h não são consultadas de novo', async () => {
    await declarationsRepo(db).upsert([
      { number: '26BR00001111111', kind: 'DUIMP', shipment_id: null, registered_at: null, channel: 'verde', channel_at: null, released_at: '2026-10-01T12:00:00.000Z', source: 'csv' },
    ]);
    const asked: string[] = [];
    const portal: DuimpPortal = {
      versaoVigente: async (numero) => (asked.push(numero), { numero, versao: '1' }),
      dadosGerais: async (numero, versao) => ({ identificacao: { numero, versao } }),
    };
    await ingestSiscomex(db, { env: {}, portal, now: () => Date.now() + 4 * 86_400_000 });
    expect(asked).not.toContain('26BR00001111111');
  });
});
