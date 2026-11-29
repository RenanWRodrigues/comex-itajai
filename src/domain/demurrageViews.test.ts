import { describe, expect, it } from 'vitest';
import { compute as ddCost } from './kpis/dd_cost';
import { ddCostBrl, ddMatrix, freeTimeList, monthsOf } from './demurrageViews';
import type { ContainerRow } from './types';

const tiers = [{ from: 1, to: null, rate_cents: 10000 }];
const box = (over: Partial<ContainerRow> & { container_no: string; carrier_id?: string | null; terminal_id?: string | null }) => ({
  discharged_at: null,
  gate_out_at: null,
  empty_returned_at: null,
  free_days_demurrage: 7,
  free_days_detention: 7,
  free_mode: 'separate' as const,
  tariff_tiers: tiers,
  currency: 'USD' as const,
  carrier_id: 'A',
  terminal_id: 'T1',
  ...over,
});

describe('freeTimeList', () => {
  const today = '2026-11-24T09:00:00-03:00';
  it('só contêineres em aberto, do mais urgente ao menos, com o segmento que está correndo (D4)', () => {
    const list = freeTimeList(
      [
        box({ container_no: 'C-OK', discharged_at: '2026-11-23T10:00:00-03:00' }), // used 2, remaining 5
        box({ container_no: 'C-D4', discharged_at: '2026-11-20T10:00:00-03:00' }), // used 5, remaining 2
        box({ container_no: 'C-DET', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00' }), // detention used 15
        box({ container_no: 'C-CLOSED', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-05T10:00:00-03:00', empty_returned_at: '2026-11-08T10:00:00-03:00' }),
        box({ container_no: 'C-NEW' }), // not discharged yet
      ],
      { today, threshold: 3 },
    );
    expect(list.map((i) => [i.container_no, i.segment, i.remaining, i.at_risk])).toEqual([
      ['C-DET', 'detention', -8, true],
      ['C-D4', 'demurrage', 2, true],
      ['C-OK', 'demurrage', 5, false],
    ]);
    expect(list[0]).toMatchObject({ excess: 8, cost_cents: 80000, next_day_cents: 10000, carrier_id: 'A', terminal_id: 'T1', currency: 'USD' });
  });

  it('custo do próximo dia segue a faixa da tarifa', () => {
    const tiered = [
      { from: 1, to: 5, rate_cents: 10000 },
      { from: 6, to: null, rate_cents: 15000 },
    ];
    const [i] = freeTimeList([box({ container_no: 'X', discharged_at: '2026-11-12T10:00:00-03:00', tariff_tiers: tiered })], { today });
    // used 13, free 7 → excess 6 (5×100 + 1×150); the 7th day costs 150
    expect(i).toMatchObject({ excess: 6, cost_cents: 65000, next_day_cents: 15000 });
  });
});

describe('ddMatrix', () => {
  const opts = { from: '2026-10-01', to: '2026-11-30', today: '2026-11-24T09:00:00-03:00' };
  const rows = [
    // D1: excess 3 → US$ 300, ends 2026-11-10
    box({ container_no: 'A1', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00', empty_returned_at: '2026-11-12T09:00:00-03:00' }),
    // ends in October: 15 days used, excess 8 → US$ 800
    box({ container_no: 'A2', discharged_at: '2026-10-01T10:00:00-03:00', gate_out_at: '2026-10-15T09:00:00-03:00', empty_returned_at: '2026-10-16T09:00:00-03:00' }),
    box({ container_no: 'B1', carrier_id: 'B', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00', empty_returned_at: '2026-11-12T09:00:00-03:00' }),
    box({ container_no: 'E1', carrier_id: 'B', currency: 'EUR', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00' }),
    box({ container_no: 'N1', carrier_id: null, discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00', empty_returned_at: '2026-11-11T09:00:00-03:00' }),
  ];

  it('soma por armador e mês do fim de cada segmento, em centavos e em US$', () => {
    const m = ddMatrix(rows, opts);
    expect(m.months).toEqual(['2026-10', '2026-11']);
    expect(m.carriers).toEqual(['A', 'B', '—']);
    expect(m.cells.find((c) => c.carrier_id === 'A' && c.ym === '2026-11')).toEqual({ carrier_id: 'A', ym: '2026-11', usd_cents: 30000, usd: 300, containers: 2 });
    expect(m.cells.find((c) => c.carrier_id === 'A' && c.ym === '2026-10')).toMatchObject({ usd: 800 });
    expect(m.other_currency_segments).toBe(2);
  });

  it('o total da matriz é o mesmo do KPI dd_cost', () => {
    const m = ddMatrix(rows, opts);
    const total = m.cells.reduce((a, c) => a + c.usd_cents, 0) / 100;
    expect(total).toBe(ddCost(rows, opts).value);
  });

  it('meses do período, inclusive virada de ano', () => {
    expect(monthsOf('2025-11-15', '2026-02-01')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(monthsOf('2026-11-01', '2026-11-30')).toEqual(['2026-11']);
  });
});

describe('ddCostBrl', () => {
  const opts = { from: '2026-11-01', to: '2026-11-30', today: '2026-11-24T09:00:00-03:00' };
  const closed = box({ container_no: 'A1', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00', empty_returned_at: '2026-11-12T09:00:00-03:00' }); // US$ 300 ending 10/11
  it('converte cada segmento pela PTAX da data de fim (ou do último dia útil antes dela)', () => {
    const rates = [
      { date: '2026-11-06', sell: 5 },
      { date: '2026-11-09', sell: 5.5 },
    ];
    // 10/11 has no quote yet: uses 09/11 (5,50) → R$ 1.650
    expect(ddCostBrl([closed], opts, rates)).toEqual({ brl_cents: 165_000, missing_rate: 0 });
  });
  it('sem PTAX conta o segmento como faltante; BRL não precisa de cotação; custo zero é ignorado', () => {
    expect(ddCostBrl([closed], opts, [])).toEqual({ brl_cents: 0, missing_rate: 1 });
    expect(ddCostBrl([{ ...closed, currency: 'BRL' }], opts, [])).toEqual({ brl_cents: 30_000, missing_rate: 0 });
    const free = box({ container_no: 'Z', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-03T09:00:00-03:00', empty_returned_at: '2026-11-04T09:00:00-03:00' });
    expect(ddCostBrl([free], opts, [])).toEqual({ brl_cents: 0, missing_rate: 0 });
  });
});

describe('ddMatrix por tipo de segmento', () => {
  const opts = { from: '2026-11-01', to: '2026-11-30', today: '2026-11-28T09:00:00-03:00' };
  const rows = [
    // demurrage: used 10, free 7 → 3 days (US$ 300), ends 10/11; detention: used 16, free 7 → 9 days (US$ 900), ends 25/11
    box({ container_no: 'S1', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00', empty_returned_at: '2026-11-25T10:00:00-03:00' }),
    // combined: used 22, free 14 → 8 days (US$ 800): only in the total
    box({ container_no: 'K1', free_mode: 'combined', free_days_demurrage: 14, discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00', empty_returned_at: '2026-11-22T10:00:00-03:00' }),
  ];
  const total = (kind?: 'demurrage' | 'detention' | 'total') => ddMatrix(rows, opts, kind).cells.reduce((a, c) => a + c.usd_cents, 0);
  it('demurrage + detention + combinado = total', () => {
    expect(total('demurrage')).toBe(30_000);
    expect(total('detention')).toBe(90_000);
    expect(total()).toBe(30_000 + 90_000 + 80_000);
    expect(total('total')).toBe(total());
  });
  it('freeTimeList leva o embarque do contêiner', () => {
    const [i] = freeTimeList([box({ container_no: 'X', shipment_id: 'S-9', discharged_at: '2026-11-20T10:00:00-03:00' })], { today: opts.today });
    expect(i!.shipment_id).toBe('S-9');
  });
});
