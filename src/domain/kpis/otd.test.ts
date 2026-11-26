import { describe, expect, it } from 'vitest';
import { ship } from '../testing/builders';
import { compute, meta } from './otd';

const base = { flow: 'import', qty_ordered: 100, qty_delivered: 100 } as const;
const NOV = { from: '2026-11-01', to: '2026-11-30' };

describe('otd', () => {
  it('no prazo quando entrega no mesmo dia local (O1)', () => {
    expect(compute([{ ...base, promised_date: '2026-11-10', delivered_at: '2026-11-10T22:00:00-03:00' } as never], NOV).value).toBe(1);
  });
  it('atrasado após a meia-noite local (O2)', () => {
    expect(compute([{ ...base, promised_date: '2026-11-10', delivered_at: '2026-11-11T00:30:00-03:00' } as never], NOV).value).toBe(0);
  });
  it('null sem entregas (O4)', () => expect(compute([], NOV).value).toBeNull());

  it('usa a data local: 00:30Z do dia 11 ainda é dia 10 em São Paulo', () => {
    expect(compute([ship({ promised_date: '2026-11-10', delivered_at: '2026-11-11T00:30:00Z' })], NOV).value).toBe(1);
  });
  it('filtra pela data prometida e ignora não entregues', () => {
    const rows = [
      ship({ promised_date: '2026-11-05', delivered_at: '2026-11-04T10:00:00-03:00' }),
      ship({ promised_date: '2026-11-06', delivered_at: '2026-11-08T10:00:00-03:00' }),
      ship({ promised_date: '2026-10-31', delivered_at: '2026-11-02T10:00:00-03:00' }), // outside the period
      ship({ promised_date: '2026-11-07', delivered_at: null }), // not delivered yet
      ship({ promised_date: null, delivered_at: '2026-11-07T10:00:00-03:00' }), // no promise
    ];
    expect(compute(rows, NOV)).toEqual({ value: 0.5, n: 2, detail: { on_time: 1 } });
  });
  it('tem meta de 95% e maior é melhor', () => {
    expect(meta).toMatchObject({ id: 'otd', unit: 'pct', target: 0.95, better: 'higher', input: 'shipments' });
  });
});
