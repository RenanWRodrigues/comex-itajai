import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import fixture from '../../../tests/fixtures/bcb/sgs-1.json';
import { assertUltimos, fromSgsDate, sgsDate, splitWindows, toPoints } from './sgs';
import { addDaysLocal, daysBetweenLocal, shiftYears } from '@/domain/time';

it('quebra períodos maiores que 10 anos', () => {
  expect(splitWindows('2000-01-01', '2026-11-24')).toEqual([
    ['2000-01-01', '2009-12-31'],
    ['2010-01-01', '2019-12-31'],
    ['2020-01-01', '2026-11-24'],
  ]);
});

describe('splitWindows', () => {
  it('período curto vira uma janela; invertido é erro', () => {
    expect(splitWindows('2026-11-19', '2026-11-24')).toEqual([['2026-11-19', '2026-11-24']]);
    expect(() => splitWindows('2026-11-25', '2026-11-24')).toThrow(/invertido/);
  });
  it('janelas contíguas, sem buraco nem sobreposição, cada uma com menos de 10 anos', () => {
    const day = fc.integer({ min: 0, max: 20_000 }).map((n) => addDaysLocal('1990-01-01', n));
    fc.assert(
      fc.property(day, day, (a, b) => {
        const [from, to] = a <= b ? [a, b] : [b, a];
        const w = splitWindows(from, to);
        return (
          w[0]![0] === from &&
          w.at(-1)![1] === to &&
          w.every(([s, e], i) => e < shiftYears(s, 10) && (i === 0 || daysBetweenLocal(w[i - 1]![1], s) === 1))
        );
      }),
    );
  });
});

describe('pontos da série', () => {
  it('converte a fixture real (data dd/MM/aaaa e valor em texto)', () => {
    expect(toPoints(fixture)).toEqual([
      { date: '2026-11-19', value: 5.8889 },
      { date: '2026-11-23', value: 5.9708 },
      { date: '2026-11-24', value: 5.8573 },
    ]);
  });
  it('descarta valor vazio ou não numérico', () => {
    expect(toPoints([{ data: '24/11/2026', valor: '' }, { data: '25/11/2026', valor: '-' }])).toEqual([]);
  });
  it('datas nos dois sentidos', () => {
    expect(sgsDate('2026-11-24')).toBe('24/11/2026');
    expect(fromSgsDate('24/11/2026')).toBe('2026-11-24');
  });
  it('/ultimos/N só até 20', () => {
    expect(() => assertUltimos(20)).not.toThrow();
    expect(() => assertUltimos(21)).toThrow(/no máximo 20/);
    expect(() => assertUltimos(0)).toThrow();
  });
});
