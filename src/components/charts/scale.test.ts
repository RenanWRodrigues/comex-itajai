import { describe, expect, it } from 'vitest';
import { nearestIndex, rebase100, summarizeSeries, tickCount, timeTickFormat, toTime } from './scale';

describe('scale helpers', () => {
  it('menos ticks abaixo de 520 px', () => {
    expect(tickCount(519, 'x')).toBe(3);
    expect(tickCount(520, 'x')).toBe(6);
    expect(tickCount(300, 'y')).toBe(3);
    expect(tickCount(900, 'y')).toBe(5);
  });

  it('datas ao meio-dia de São Paulo; mês = dia 1', () => {
    expect(new Date(toTime('2026-11-24')).toISOString()).toBe('2026-11-24T15:00:00.000Z');
    expect(toTime('2026-11')).toBe(toTime('2026-11-01'));
    expect(() => toTime('24/11/2026')).toThrow(/data inválida/);
  });

  it('rótulos do eixo de tempo', () => {
    expect(timeTickFormat(400 * 86_400_000)(toTime('2026-11-01'))).toBe('nov/26');
    expect(timeTickFormat(30 * 86_400_000)(toTime('2026-11-05'))).toBe('05/11');
  });

  it('base 100 pelo primeiro valor válido', () => {
    expect(
      rebase100([
        ['2026-01', null],
        ['2026-02', 4],
        ['2026-03', 5],
      ]),
    ).toEqual([
      ['2026-01', null],
      ['2026-02', 100],
      ['2026-03', 125],
    ]);
    expect(rebase100([['2026-01', 0]])).toEqual([['2026-01', null]]);
  });

  it('ponto mais próximo', () => {
    expect(nearestIndex([], 5)).toBe(-1);
    expect(nearestIndex([0, 10, 20], 4)).toBe(0);
    expect(nearestIndex([0, 10, 20], 5)).toBe(0);
    expect(nearestIndex([0, 10, 20], 6)).toBe(1);
    expect(nearestIndex([0, 10, 20], 99)).toBe(2);
  });

  it('resumo em texto para leitores de tela', () => {
    expect(
      summarizeSeries('USD/BRL', [
        ['2026-10-01', 5.2],
        ['2026-11-01', 5.6],
      ]),
    ).toBe('USD/BRL: de 5,20 (01/10/2026) a 5,60 (01/11/2026), mínimo 5,20 e máximo 5,60');
    expect(summarizeSeries('FOB', [['2026-09', 3]], (v) => `${v} mi`)).toBe('FOB: 3 mi (09/2026)');
    expect(summarizeSeries('X', [['2026-09', null]])).toBe('X: sem dados');
  });
});
