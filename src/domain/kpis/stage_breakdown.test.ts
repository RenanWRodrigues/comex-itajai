import { describe, expect, it } from 'vitest';
import { NOV, ship } from '../testing/builders';
import { compute, meta, STAGES } from './stage_breakdown';

const full = ship({
  atd: '2026-10-01T00:00:00-03:00',
  ata: '2026-11-01T00:00:00-03:00', // transit 31
  berthed_at: '2026-11-02T00:00:00-03:00', // wait 1
  discharged_at: '2026-11-02T12:00:00-03:00', // discharge 0.5
  registered_at: '2026-11-03T12:00:00-03:00', // registration 1
  channel_at: '2026-11-04T00:00:00-03:00', // channel 0.5
  released_at: '2026-11-05T00:00:00-03:00', // release 1
  gate_out_at: '2026-11-07T00:00:00-03:00', // pickup 2
  delivered_at: '2026-11-08T00:00:00-03:00', // delivery 1
});

describe('stage_breakdown', () => {
  it('mede as oito etapas em ordem e soma as médias', () => {
    const r = compute([full], NOV);
    expect(r.detail!.stages.map((s) => [s.id, s.mean])).toEqual([
      ['transit', 31],
      ['berth_wait', 1],
      ['discharge', 0.5],
      ['registration', 1],
      ['channel', 0.5],
      ['release', 1],
      ['pickup', 2],
      ['delivery', 1],
    ]);
    expect(r.value).toBe(38);
    expect(r.n).toBe(1);
    expect(STAGES).toHaveLength(8);
  });

  it('etapa sem timestamp não entra na média (não vira zero) e é contada como faltante', () => {
    const noBerth = ship({ ...full, id: 'X', berthed_at: null, discharged_at: '2026-11-03T00:00:00-03:00' });
    const r = compute([full, noBerth], NOV);
    const by = Object.fromEntries(r.detail!.stages.map((s) => [s.id, s]));
    expect(by.berth_wait).toMatchObject({ mean: 1, n: 1 }); // only `full`; noBerth has no berth end
    expect(by.discharge).toMatchObject({ mean: 0.5, n: 1, missing: 1 }); // noBerth: discharge end but no start
    expect(by.transit).toMatchObject({ mean: 31, n: 2 });
    expect(r.detail!.missing).toBe(1);
  });

  it('null quando nenhuma etapa tem dados', () => {
    const r = compute([], NOV);
    expect(r.value).toBeNull();
    expect(r.n).toBe(0);
    expect(r.detail!.stages.every((s) => s.mean === null && s.p90 === null)).toBe(true);
  });

  it('referência é o fim de cada etapa', () => expect(meta.refDate).toBe('fim de cada etapa'));
});

describe('stage_breakdown — timestamps faltando (prompt 17)', () => {
  it('ignora etapa sem timestamps em vez de contar zero', () => {
    const base = { registered_at: '2026-11-03T09:00:00-03:00', released_at: '2026-11-06T09:00:00-03:00' };
    const rows = [
      ship({ ...base, channel_at: '2026-11-05T09:00:00-03:00' }), // parametrização = 2 dias
      ship({ ...base, channel_at: null }), // sem channel_at
    ];
    const channel = compute(rows, NOV).detail!.stages.find((s) => s.id === 'channel')!;
    expect(channel).toMatchObject({ mean: 2, n: 1 });
    // without channel_at the next stage (liberação) has no start either: excluded and counted as missing
    const release = compute(rows, NOV).detail!.stages.find((s) => s.id === 'release')!;
    expect(release).toMatchObject({ mean: 1, n: 1, missing: 1 });
  });
});
