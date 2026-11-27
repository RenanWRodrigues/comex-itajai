import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MAX_RATE_AGE_DAYS, rateOn, toBrl } from './fx';

it('usa o último dia útil anterior quando não há PTAX no dia', () => {
  const rates = [
    { date: '2026-11-20', sell: 5.6 },
    { date: '2026-11-23', sell: 5.75 },
  ];
  expect(toBrl(10_000, 'USD', '2026-11-22', rates)).toBe(56_000); // domingo 22/11 → sexta 20/11
});

describe('toBrl', () => {
  const rates = [
    { date: '2026-11-19', sell: 5.8889, currency: 'USD' as const },
    { date: '2026-11-23', sell: 5.9708, currency: 'USD' as const },
    { date: '2026-11-23', sell: 6.5076, currency: 'EUR' as const },
  ];

  it('usa a cotação do próprio dia e arredonda para centavos', () => {
    expect(toBrl(30_000, 'USD', '2026-11-23', rates)).toBe(179_124); // US$ 300 × 5,9708
    expect(toBrl(1, 'USD', '2026-11-23', rates)).toBe(6);
  });

  it('feriado (20/11) cai no dia útil anterior', () => {
    expect(toBrl(10_000, 'USD', '2026-11-20', rates)).toBe(58_889);
  });

  it('separa por moeda e real não converte', () => {
    expect(toBrl(10_000, 'EUR', '2026-11-24', rates)).toBe(65_076);
    expect(toBrl(10_000, 'EUR', '2026-11-19', rates)).toBeNull(); // no EUR rate on or before
    expect(toBrl(12_345, 'BRL', '2000-01-01', [])).toBe(12_345);
  });

  it('usa a data local de São Paulo quando recebe um instante', () => {
    // 24/11 01:00Z = 23/11 22:00 in São Paulo → rate of 23/11.
    expect(toBrl(10_000, 'USD', '2026-11-24T01:00:00Z', rates)).toBe(59_708);
  });

  it('cotação velha demais é tratada como ausente', () => {
    expect(rateOn('2026-11-30', rates)).toEqual(rates[1]);
    expect(rateOn('2026-12-01', rates)).toBeNull(); // 8 days after the last quote
    expect(MAX_RATE_AGE_DAYS).toBe(7);
    expect(toBrl(10_000, 'USD', '2027-01-15', rates)).toBeNull();
  });

  it('valor negativo (estorno) arredonda simétrico', () => {
    expect(toBrl(-1, 'USD', '2026-11-23', rates)).toBe(-6);
  });

  it('é linear no valor (a menos do arredondamento)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e9 }), fc.integer({ min: 0, max: 1e9 }), (a, b) => {
        const sum = toBrl(a + b, 'USD', '2026-11-23', rates)!;
        return Math.abs(sum - (toBrl(a, 'USD', '2026-11-23', rates)! + toBrl(b, 'USD', '2026-11-23', rates)!)) <= 1;
      }),
    );
  });
});
