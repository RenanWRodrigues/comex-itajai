import { describe, expect, it } from 'vitest';
import { decl, NOV } from '../testing/builders';
import { CHANNELS, compute, meta } from './channel_mix';

const reg = '2026-11-03T09:00:00-03:00';

describe('channel_mix', () => {
  it('conta e reparte por canal, com o tempo médio de cada um', () => {
    const rows = [
      decl({ registered_at: reg, channel: 'verde', released_at: '2026-11-03T21:00:00-03:00' }), // 0.5
      decl({ registered_at: reg, channel: 'verde', released_at: '2026-11-04T21:00:00-03:00' }), // 1.5
      decl({ registered_at: reg, channel: 'verde' }), // not released yet
      decl({ registered_at: reg, channel: 'vermelho', released_at: '2026-11-08T09:00:00-03:00' }), // 5
      decl({ registered_at: reg, channel: null }), // not parametrised: out
      decl({ registered_at: '2026-10-20T09:00:00-03:00', channel: 'amarelo' }), // outside
    ];
    const r = compute(rows, NOV);
    expect(r.value).toBe(0.75);
    expect(r.n).toBe(4);
    expect(r.detail!.channels.verde).toEqual({ count: 3, share: 0.75, clearance_days: 1, clearance_n: 2 });
    expect(r.detail!.channels.vermelho).toEqual({ count: 1, share: 0.25, clearance_days: 5, clearance_n: 1 });
    expect(r.detail!.channels.amarelo).toEqual({ count: 0, share: 0, clearance_days: null, clearance_n: 0 });
  });
  it('ignora liberação anterior ao registro no tempo médio', () => {
    const r = compute([decl({ registered_at: reg, channel: 'cinza', released_at: '2026-11-02T09:00:00-03:00' })], NOV);
    expect(r.detail!.channels.cinza).toMatchObject({ count: 1, clearance_days: null, clearance_n: 0 });
  });
  it('null sem declarações parametrizadas', () => {
    const r = compute([], NOV);
    expect(r.value).toBeNull();
    expect(r.detail!.channels.verde.share).toBeNull();
  });
  it('tem os quatro canais', () => {
    expect(CHANNELS).toEqual(['verde', 'amarelo', 'vermelho', 'cinza']);
    expect(meta.unit).toBe('pct');
  });
});
