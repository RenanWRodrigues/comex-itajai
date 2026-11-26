import { afterEach, describe, expect, it, vi } from 'vitest';
import vectors from '../../.claude/skills/kpi-comex-maritimo/vectors/demurrage.json';
import {
  assertTiers,
  atRisk,
  computeContainerDD,
  daysUsed,
  excessDays,
  freeDaysRemaining,
  teuOf,
  tieredCost,
} from './demurrage';
import { container } from './testing/builders';

const TODAY = '2026-11-30T12:00:00-03:00';

describe('demurrage — vetores de docs/KPIS.md', () => {
  it.each(vectors)('$id', (v) => {
    const r = computeContainerDD(
      {
        discharged_at: v.discharged_at,
        gate_out_at: v.gate_out_at,
        empty_returned_at: null,
        free_days_demurrage: v.free_days,
        free_days_detention: 0,
        free_mode: 'separate',
        tariff_tiers: v.tiers,
      },
      { today: v.today ?? TODAY, threshold: v.threshold ?? 3 },
    );
    expect(r.demurrage.used).toBe(v.expect.used);
    if ('excess' in v.expect) expect(r.demurrage.excess).toBe(v.expect.excess);
    if ('cost_cents' in v.expect) expect(r.demurrage.cost_cents).toBe(v.expect.cost_cents);
    if ('remaining' in v.expect) expect(r.demurrage.remaining).toBe(v.expect.remaining);
    if ('at_risk' in v.expect) expect(r.atRisk).toBe(v.expect.at_risk);
  });

  it('modo combinado usa um único free time (D5)', () => {
    const r = computeContainerDD(
      {
        discharged_at: '2026-11-01T08:00:00-03:00',
        gate_out_at: '2026-11-08T10:00:00-03:00',
        empty_returned_at: '2026-11-12T16:00:00-03:00',
        free_days_demurrage: 14,
        free_days_detention: 0,
        free_mode: 'combined',
        tariff_tiers: [{ from: 1, to: null, rate_cents: 10000 }],
      },
      { today: TODAY, threshold: 3 },
    );
    expect(r.combined!.used).toBe(12);
    expect(r.combined!.excess).toBe(0);
  });

  it('detention conta da saída até a devolução do vazio (D7)', () => {
    const r = computeContainerDD(
      {
        discharged_at: '2026-11-05T08:00:00-03:00',
        gate_out_at: '2026-11-10T08:00:00-03:00',
        empty_returned_at: '2026-11-25T08:00:00-03:00',
        free_days_demurrage: 7,
        free_days_detention: 10,
        free_mode: 'separate',
        tariff_tiers: [{ from: 1, to: null, rate_cents: 8000 }],
      },
      { today: TODAY, threshold: 3 },
    );
    expect(r.detention.used).toBe(16);
    expect(r.detention.excess).toBe(6);
    expect(r.detention.cost_cents).toBe(48000);
  });
});

describe('daysUsed', () => {
  it('conta o dia da descarga como dia 1', () => {
    expect(daysUsed('2026-11-01T10:00:00-03:00', '2026-11-01T18:00:00-03:00')).toBe(1);
  });
  it('usa a data local de São Paulo, não a UTC', () => {
    // 2026-11-02T01:00Z is still 1 Nov in São Paulo (22:00).
    expect(daysUsed('2026-11-01T08:00:00-03:00', '2026-11-02T01:00:00Z')).toBe(1);
  });
  it('nunca é negativo quando o fim vem antes do início (dado ruim)', () => {
    expect(daysUsed('2026-11-10', '2026-11-01')).toBe(0);
  });
});

describe('excessDays, freeDaysRemaining e atRisk', () => {
  it('excedente é zero dentro do free time', () => {
    expect(excessDays(7, 7)).toBe(0);
    expect(excessDays(9, 7)).toBe(2);
  });
  it('dias restantes podem ser negativos', () => expect(freeDaysRemaining(7, 10)).toBe(-3));
  it('em risco no limite e quando já excedido', () => {
    expect(atRisk(3)).toBe(true);
    expect(atRisk(4)).toBe(false);
    expect(atRisk(-2, 0)).toBe(true);
  });
});

describe('tieredCost', () => {
  const tiers = [
    { from: 1, to: 5, rate_cents: 10000 },
    { from: 6, to: null, rate_cents: 15000 },
  ];
  it('soma faixa por faixa (D3)', () => expect(tieredCost(8, tiers)).toBe(95000));
  it('custa zero sem excedente', () => {
    expect(tieredCost(0, tiers)).toBe(0);
    expect(tieredCost(-1, [])).toBe(0);
  });
  it('estende a última faixa fechada pela sua tarifa', () => {
    expect(tieredCost(7, [{ from: 1, to: 5, rate_cents: 100 }])).toBe(700);
  });
  it('rejeita faixas com buraco, sobreposição ou vazias', () => {
    expect(() => tieredCost(3, [])).toThrow(/sem faixas/);
    expect(() => assertTiers([{ from: 2, to: null, rate_cents: 1 }])).toThrow(/começar no dia 1/);
    expect(() =>
      assertTiers([
        { from: 1, to: 3, rate_cents: 1 },
        { from: 5, to: null, rate_cents: 1 },
      ]),
    ).toThrow(/começar no dia 4/);
    expect(() =>
      assertTiers([
        { from: 1, to: null, rate_cents: 1 },
        { from: 2, to: null, rate_cents: 1 },
      ]),
    ).toThrow(/última faixa/);
    expect(() => assertTiers([{ from: 1, to: 0, rate_cents: 1 }])).toThrow(/termina antes/);
    expect(() => assertTiers([{ from: 1, to: null, rate_cents: -1 }])).toThrow(/negativa/);
  });
});

describe('computeContainerDD', () => {
  afterEach(() => vi.useRealTimers());

  it('contêiner ainda não descarregado não conta nada nem está em aberto', () => {
    const r = computeContainerDD(container(), { today: TODAY });
    expect(r.demurrage).toMatchObject({ started: false, used: 0, excess: 0, remaining: 7 });
    expect(r.open).toBe(false);
    expect(r.remaining).toBeNull();
    expect(r.atRisk).toBe(false);
    expect(r.cost_cents).toBe(0);
  });

  it('após a saída, o detention passa a correr e define o risco', () => {
    const r = computeContainerDD(
      container({ discharged_at: '2026-11-20T08:00:00-03:00', gate_out_at: '2026-11-22T08:00:00-03:00', free_days_detention: 10 }),
      { today: '2026-11-29T12:00:00-03:00' },
    );
    expect(r.demurrage).toMatchObject({ open: false, used: 3 });
    expect(r.detention).toMatchObject({ open: true, used: 8, remaining: 2, end: '2026-11-29' });
    expect(r.atRisk).toBe(true);
  });

  it('soma demurrage e detention no modo separado', () => {
    const r = computeContainerDD(
      container({
        discharged_at: '2026-11-01T08:00:00-03:00',
        gate_out_at: '2026-11-10T08:00:00-03:00',
        empty_returned_at: '2026-11-20T08:00:00-03:00',
      }),
      { today: TODAY },
    );
    // demurrage 10 used − 7 = 3; detention 11 used − 7 = 4
    expect(r.excess).toBe(7);
    expect(r.cost_cents).toBe(70000);
    expect(r.billed.map((s) => s.kind)).toEqual(['demurrage', 'detention']);
    expect(r.open).toBe(false);
    expect(r.atRisk).toBe(false);
  });

  it('no modo combinado cobra só o segmento combinado e o risco vem dele', () => {
    const r = computeContainerDD(
      container({ discharged_at: '2026-11-20T08:00:00-03:00', gate_out_at: '2026-11-22T08:00:00-03:00', free_mode: 'combined', free_days_demurrage: 12 }),
      { today: '2026-11-30T12:00:00-03:00', threshold: 1 },
    );
    expect(r.billed.map((s) => s.kind)).toEqual(['combined']);
    expect(r.combined).toMatchObject({ open: true, used: 11, remaining: 1 });
    expect(r.atRisk).toBe(true);
    expect(r.currency).toBe('USD');
  });

  it('modo combinado encerrado não está em risco', () => {
    const r = computeContainerDD(
      container({
        discharged_at: '2026-11-01T08:00:00-03:00',
        gate_out_at: '2026-11-02T08:00:00-03:00',
        empty_returned_at: '2026-11-03T08:00:00-03:00',
        free_mode: 'combined',
        currency: 'EUR',
      }),
      { today: TODAY },
    );
    expect(r.remaining).toBeNull();
    expect(r.atRisk).toBe(false);
    expect(r.currency).toBe('EUR');
  });

  it('usa o relógio real quando hoje não é informado', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-24T12:00:00-03:00'));
    const r = computeContainerDD(container({ discharged_at: '2026-11-20T08:00:00-03:00' }));
    expect(r.demurrage).toMatchObject({ used: 5, remaining: 2 });
    expect(r.atRisk).toBe(true);
  });
});

describe('teuOf', () => {
  it('20 pés = 1 TEU, 40 e 45 pés = 2 TEU, desconhecido = 1', () => {
    expect(teuOf('20DC')).toBe(1);
    expect(teuOf('40HC')).toBe(2);
    expect(teuOf('45HC')).toBe(2);
    expect(teuOf(undefined)).toBe(1);
  });
});
