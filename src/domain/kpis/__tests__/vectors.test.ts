/**
 * Mandatory test vectors of docs/KPIS.md ("Vetores de teste obrigatórios"), one `it` per row of the table.
 * If a formula changes, change the document and these vectors in the same commit (skill kpi-comex-maritimo).
 */
import { describe, expect, it } from 'vitest';
import { computeContainerDD } from '../../demurrage';
import { comex, container, decl, NOV, ship } from '../../testing/builders';
import { compute as clearance } from '../clearance_time';
import { compute as hhi } from '../hhi';
import { compute as otd } from '../otd';
import { compute as otif } from '../otif';
import { compute as reliability } from '../schedule_reliability';
import { compute as split } from '../volume_price_split';

const today = '2026-11-30T12:00:00-03:00';
const usd100 = [{ from: 1, to: null, rate_cents: 10_000 }];
const dd = (c: Parameters<typeof container>[0], t = today) => computeContainerDD(container(c), { today: t, threshold: 3 });

describe('vetores de demurrage e detention', () => {
  it('D1: usados 10, excedente 3, custo US$ 300', () => {
    const r = dd({ discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-10T09:00:00-03:00', tariff_tiers: usd100 });
    expect(r.demurrage).toMatchObject({ used: 10, excess: 3, cost_cents: 30_000 });
  });
  it('D2: virada da meia-noite — usados 2, excedente 0, custo 0', () => {
    const r = dd({ discharged_at: '2026-11-01T23:50:00-03:00', gate_out_at: '2026-11-02T00:10:00-03:00', tariff_tiers: usd100 });
    expect(r.demurrage).toMatchObject({ used: 2, excess: 0, cost_cents: 0 });
  });
  it('D3: faixas 1–5 = 100 e 6+ = 150 — custo US$ 950', () => {
    const r = dd({
      discharged_at: '2026-11-01T08:00:00-03:00',
      gate_out_at: '2026-11-15T17:00:00-03:00',
      tariff_tiers: [
        { from: 1, to: 5, rate_cents: 10_000 },
        { from: 6, to: null, rate_cents: 15_000 },
      ],
    });
    expect(r.demurrage).toMatchObject({ used: 15, excess: 8, cost_cents: 95_000 });
  });
  it('D4: em aberto — usados 5, restantes 2, em risco', () => {
    const r = dd({ discharged_at: '2026-11-20T08:00:00-03:00' }, '2026-11-24T12:00:00-03:00');
    expect(r.demurrage).toMatchObject({ used: 5, remaining: 2, open: true });
    expect(r.atRisk).toBe(true);
  });
  it('D5: combinado — usados 12, excedente 0', () => {
    const r = dd({
      discharged_at: '2026-11-01T08:00:00-03:00',
      gate_out_at: '2026-11-08T10:00:00-03:00',
      empty_returned_at: '2026-11-12T16:00:00-03:00',
      free_mode: 'combined',
      free_days_demurrage: 14,
    });
    expect(r.combined).toMatchObject({ used: 12, excess: 0 });
    expect(r.cost_cents).toBe(0);
  });
  it('D6: fuso — descarga 31/10 23:30 local, usados 8, excedente 1', () => {
    const r = dd({ discharged_at: '2026-11-01T02:30:00Z', gate_out_at: '2026-11-07T12:00:00-03:00', tariff_tiers: usd100 });
    expect(r.demurrage).toMatchObject({ used: 8, excess: 1 });
  });
  it('D7: detention — usados 16, excedente 6, custo US$ 480', () => {
    const r = dd({
      discharged_at: '2026-11-05T08:00:00-03:00',
      gate_out_at: '2026-11-10T08:00:00-03:00',
      empty_returned_at: '2026-11-25T08:00:00-03:00',
      free_days_detention: 10,
      tariff_tiers: [{ from: 1, to: null, rate_cents: 8_000 }],
    });
    expect(r.detention).toMatchObject({ used: 16, excess: 6, cost_cents: 48_000 });
  });
});

describe('vetores de nível de serviço', () => {
  const delivered = (at: string, qty = 100) =>
    ship({ promised_date: '2026-11-10', delivered_at: at, qty_ordered: 100, qty_delivered: qty });

  it('O1: entregue às 22:00 do dia prometido está no prazo', () => {
    expect(otd([delivered('2026-11-10T22:00:00-03:00')], NOV).value).toBe(1);
  });
  it('O2: entregue às 00:30 do dia seguinte está atrasado', () => {
    expect(otd([delivered('2026-11-11T00:30:00-03:00')], NOV).value).toBe(0);
  });
  it('O3: no prazo mas com 98 de 100 não é OTIF', () => {
    const r = otif([delivered('2026-11-09T10:00:00-03:00', 98)], NOV);
    expect(r.value).toBe(0);
    expect(r.detail).toEqual({ on_time: 1, in_full: 0 });
  });
  it('O4: sem entregas o OTD é null, nunca 0%', () => {
    expect(otd([], NOV).value).toBeNull();
  });
  it('S1: ATA 23 h depois do ETA está no prazo', () => {
    const r = reliability([ship({ eta_initial: '2026-11-05T10:00:00-03:00', ata: '2026-11-06T09:00:00-03:00' })], NOV);
    expect(r.value).toBe(1);
  });
  it('S2: ATA 25 h depois do ETA está atrasado', () => {
    const r = reliability([ship({ eta_initial: '2026-11-05T10:00:00-03:00', ata: '2026-11-06T11:00:00-03:00' })], NOV);
    expect(r.value).toBe(0);
  });
});

describe('vetores de prazo e comércio exterior', () => {
  it('H1: participações 50%, 30% e 20% → HHI 3.800', () => {
    const rows = [
      comex({ country_iso3: 'CHN', fob_usd: 500 }),
      comex({ country_iso3: 'USA', fob_usd: 300 }),
      comex({ country_iso3: 'ARG', fob_usd: 200 }),
    ];
    expect(hhi(rows, NOV).value).toBeCloseTo(3800, 9);
  });
  it('C1: registro 03/11 09:00 e liberação 05/11 15:00 → 2,25 dias', () => {
    const r = clearance([decl({ registered_at: '2026-11-03T09:00:00-03:00', released_at: '2026-11-05T15:00:00-03:00' })], NOV);
    expect(r.value).toBe(2.25);
  });
  it('P1: Δvalor 100.000 = volume 40.000 + preço 60.000', () => {
    const rows = [
      comex({ year_month: '2025-11', kg: 100_000, fob_usd: 200_000 }),
      comex({ year_month: '2026-11', kg: 120_000, fob_usd: 300_000 }),
    ];
    const r = split(rows, NOV);
    expect(r.value).toBe(100_000);
    expect(r.detail!.volume).toBeCloseTo(40_000, 6);
    expect(r.detail!.price).toBeCloseTo(60_000, 6);
  });
});
