import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDaysLocal,
  daysBetweenLocal,
  elapsedDays,
  hoursBetween,
  inPeriod,
  isLocalDate,
  localDate,
  shiftYears,
  startOfLocalDay,
  toTz,
  todayLocal,
} from './time';

describe('localDate', () => {
  it('converte o instante para a data de São Paulo', () => {
    expect(localDate('2026-11-01T02:30:00Z')).toBe('2026-10-31'); // 23:30 local (D6)
    expect(localDate('2026-11-10T22:00:00-03:00')).toBe('2026-11-10');
    expect(localDate(new Date('2026-11-11T03:00:00Z'))).toBe('2026-11-11');
  });
  it('não desloca uma data local', () => expect(localDate('2026-11-10')).toBe('2026-11-10'));
  it('rejeita data inválida', () => expect(() => localDate('ontem')).toThrow(/Data inválida/));
  it('usa o horário de verão antigo quando ele existia (2018: UTC−2)', () => {
    // 2018-11-05T01:30Z = 23:30 of 4 Nov in UTC−2.
    expect(localDate('2018-11-05T01:30:00Z')).toBe('2018-11-04');
  });
});

describe('daysBetweenLocal', () => {
  it('conta dias de calendário local', () => {
    expect(daysBetweenLocal('2026-11-01T23:50:00-03:00', '2026-11-02T00:10:00-03:00')).toBe(1);
    expect(daysBetweenLocal('2026-11-10', '2026-11-01')).toBe(-9);
  });
  it('atravessa fim de ano e 29 de fevereiro', () => {
    expect(daysBetweenLocal('2027-12-31', '2028-03-01')).toBe(61);
  });
  it('rejeita data local malformada', () => {
    expect(() => addDaysLocal('2026-13', 1)).toThrow(/Data local inválida/);
  });
});

describe('hoursBetween e elapsedDays', () => {
  it('mede o tempo exato independente do fuso (C1: 54 h = 2,25 dias)', () => {
    expect(hoursBetween('2026-11-03T09:00:00-03:00', '2026-11-05T15:00:00-03:00')).toBe(54);
    expect(elapsedDays('2026-11-03T12:00:00Z', '2026-11-05T15:00:00-03:00')).toBe(2.25);
  });
  it('rejeita instante inválido', () => expect(() => hoursBetween('x', '2026-11-03T09:00:00Z')).toThrow());
});

describe('inPeriod', () => {
  it('inclui os dois extremos pela data local', () => {
    expect(inPeriod('2026-11-01T00:30:00-03:00', '2026-11-01', '2026-11-30')).toBe(true);
    expect(inPeriod('2026-12-01T02:00:00Z', '2026-11-01', '2026-11-30')).toBe(true); // 30/11 23:00 local
    expect(inPeriod('2026-12-01', '2026-11-01', '2026-11-30')).toBe(false);
  });
  it('data ausente fica fora do período', () => {
    expect(inPeriod(null, '2026-11-01', '2026-11-30')).toBe(false);
    expect(inPeriod(undefined, '2026-11-01', '2026-11-30')).toBe(false);
  });
});

describe('aritmética de datas locais', () => {
  it('soma dias', () => expect(addDaysLocal('2026-12-30', 3)).toBe('2027-01-02'));
  it('volta um ano e trata 29/02', () => {
    expect(shiftYears('2026-11-24', -1)).toBe('2025-11-24');
    expect(shiftYears('2028-02-29', -1)).toBe('2027-02-28');
    expect(shiftYears('2027-02-28', 1)).toBe('2028-02-28');
    expect(() => shiftYears('24/11/2026', 1)).toThrow(/Data local inválida/);
  });
  it('reconhece data local', () => {
    expect(isLocalDate('2026-11-24')).toBe(true);
    expect(isLocalDate('2026-11-24T00:00:00Z')).toBe(false);
  });
});

describe('startOfLocalDay', () => {
  it('é a meia-noite de São Paulo', () => {
    expect(startOfLocalDay('2026-11-24').toISOString()).toBe('2026-11-24T03:00:00.000Z');
    // DST start: midnight did not exist, the day began at 01:00 (UTC−2) = 03:00Z, never in 3 Nov.
    expect(startOfLocalDay('2018-11-04').toISOString()).toBe('2018-11-04T03:00:00.000Z');
    expect(localDate(new Date(startOfLocalDay('2018-11-04').getTime() - 1))).toBe('2018-11-03');
    expect(() => startOfLocalDay('24/11/2026')).toThrow(/Data local inválida/);
  });
});

describe('relógio', () => {
  afterEach(() => vi.useRealTimers());
  it('hoje é a data local de agora', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T01:00:00Z')); // 24/11 22:00 local
    expect(todayLocal()).toBe('2026-11-24');
    expect(todayLocal('2026-11-25T12:00:00-03:00')).toBe('2026-11-25');
  });
  it('toTz devolve o relógio de parede de São Paulo', () => {
    const d = toTz('2026-11-24T15:00:00Z');
    expect([d.getHours(), d.getMinutes()]).toEqual([12, 0]);
  });
});
