import { describe, expect, it } from 'vitest';
import { createFakePortal, fakeDeclarations, fakeDuimpNumber, fakeTimeline } from './fake';
import { mapDuimp } from './map';

it('gera canais na proporção esperada e datas coerentes', () => {
  const d = fakeDeclarations({ seed: 1, n: 2000 });
  const verde = d.filter((x) => x.channel === 'verde').length / d.length;
  expect(verde).toBeGreaterThan(0.8);
  d.forEach((x) => {
    if (x.released_at) expect(new Date(x.released_at) >= new Date(x.registered_at!)).toBe(true);
  });
});

describe('fake do Portal Único', () => {
  it('é determinístico, com números de DUIMP simulados bem formados e únicos', () => {
    const a = fakeDeclarations({ seed: 7, n: 50 });
    expect(fakeDeclarations({ seed: 7, n: 50 })).toEqual(a);
    expect(new Set(a.map((x) => x.number)).size).toBe(50);
    expect(a.every((x) => /^\d{2}BR9\d{10}$/.test(x.number))).toBe(true);
    expect(fakeDuimpNumber(2026, 1)).toMatch(/^26BR9000000001\d$/);
  });

  it('canal sai depois do registro e o desembaraço depois do canal', () => {
    for (const x of fakeDeclarations({ seed: 3, n: 500 })) {
      if (x.channel_at) expect(x.channel_at >= x.registered_at!).toBe(true);
      if (x.released_at) expect(x.released_at > x.channel_at!).toBe(true);
    }
  });

  it('a situação evolui com o relógio: aguardando canal → canal → desembaraçada', async () => {
    const reg = Date.parse('2026-11-20T09:00:00-03:00');
    const numero = '26BR90000000424';
    const t = fakeTimeline(11, numero, reg);
    let now = reg + 60_000;
    const portal = createFakePortal({ seed: 11, now: () => now, known: new Map([[numero, { registered_at: new Date(reg).toISOString(), channel: null, released_at: null }]]) });
    const v = await portal.versaoVigente(numero);
    expect(v).toEqual({ numero, versao: '1', dataRegistro: new Date(reg).toISOString() });
    let c = await portal.dadosGerais(numero, '1');
    expect(c.situacao?.situacaoDuimp).toBe('REGISTRADA_AGUARDANDO_CANAL');
    expect(c.resultadoAnaliseRisco?.canalConsolidado).toBeUndefined();
    now = t.channelAt + 1;
    c = await portal.dadosGerais(numero, '1');
    expect(c.resultadoAnaliseRisco?.canalConsolidado).toBe(t.channel.toUpperCase());
    now = t.releasedAt + 1;
    c = await portal.dadosGerais(numero, '1');
    expect(c.situacao?.situacaoDuimp).toBe('DESEMBARACADA_CARGA_ENTREGUE');
    expect(mapDuimp(c, null, new Date(now).toISOString())).toMatchObject({ channel: t.channel, released_at: new Date(now).toISOString() });
  });

  it('não contradiz o que o banco já sabe (canal e desembaraço do seed)', async () => {
    const numero = 'SIM-DUIMP-000001';
    const reg = '2026-11-01T10:00:00.000Z';
    const portal = createFakePortal({
      seed: 1,
      now: () => Date.parse(reg) + 1000,
      known: new Map([[numero, { registered_at: reg, channel: 'vermelho', released_at: '2026-11-03T10:00:00.000Z' }]]),
    });
    const c = await portal.dadosGerais(numero, '1');
    expect(c.resultadoAnaliseRisco?.canalConsolidado).toBe('VERMELHO');
    expect(c.situacao?.situacaoDuimp).toBe('DESEMBARACADA_CARGA_ENTREGUE');
  });

  it('número desconhecido ganha um registro determinístico nos últimos 30 dias', async () => {
    const now = Date.parse('2026-11-24T12:00:00-03:00');
    const portal = createFakePortal({ now: () => now });
    const a = await portal.versaoVigente('26BR90000007771');
    const b = await createFakePortal({ now: () => now }).versaoVigente('26BR90000007771');
    expect(a).toEqual(b);
    expect(now - Date.parse(a.dataRegistro!)).toBeLessThanOrEqual(30 * 86_400_000);
  });
});
