import { describe, expect, it } from 'vitest';
import { boolCell, centsCell, enumCell, instantCell, intCell, localDateCell, neutralize, numberCell, text, tiersCell } from './fields';

describe('text e neutralize', () => {
  it.each(['=SOMA(A1)', '+5', '-cmd', '@x', '\tx', '\rx'])('fórmula "%s" vira texto', (v) => {
    expect(neutralize(v).startsWith("'")).toBe(true);
  });
  it('texto normal fica igual; vazio vira null', () => {
    expect(text('  BK-0001 ')).toEqual({ ok: true, value: 'BK-0001' });
    expect(text('   ')).toEqual({ ok: true, value: null });
    expect(text('=1+1')).toEqual({ ok: true, value: "'=1+1" });
  });
});

describe('datas', () => {
  it('data e hora de Brasília (com ou sem segundos) e ISO com fuso', () => {
    expect(instantCell('24/11/2026 14:30')).toEqual({ ok: true, value: '2026-11-24T17:30:00.000Z' });
    expect(instantCell('24/11/2026 14:30:15')).toEqual({ ok: true, value: '2026-11-24T17:30:15.000Z' });
    expect(instantCell('2026-11-24T14:30:00-0300')).toEqual({ ok: true, value: '2026-11-24T17:30:00.000Z' });
    expect(instantCell('2026-11-24T17:30:00Z')).toEqual({ ok: true, value: '2026-11-24T17:30:00.000Z' });
    expect(instantCell('')).toEqual({ ok: true, value: null });
  });
  it('horário de verão antigo de Brasília (UTC−2)', () => {
    expect(instantCell('15/01/2018 10:00')).toEqual({ ok: true, value: '2018-01-15T12:00:00.000Z' });
  });
  it.each(['31/02/2026 10:00', '24/11/2026 25:00', '24/11/2026 10:61', '2026-11-24 14:30', 'ontem'])('recusa "%s"', (v) => {
    expect(instantCell(v)).toMatchObject({ ok: false, error: expect.stringMatching(/data e hora inválida/) });
  });
  it('data local brasileira ou ISO', () => {
    expect(localDateCell('20/11/2026')).toEqual({ ok: true, value: '2026-11-20' });
    expect(localDateCell('2026-11-20')).toEqual({ ok: true, value: '2026-11-20' });
    expect(localDateCell('')).toEqual({ ok: true, value: null });
    expect(localDateCell('29/02/2027')).toMatchObject({ ok: false });
    expect(localDateCell('20-11-2026')).toMatchObject({ ok: false, error: expect.stringMatching(/dd\/mm\/aaaa/) });
  });
});

describe('números', () => {
  it.each([
    ['2,5', 2.5],
    ['1.234,56', 1234.56],
    ['120.00', 120],
    ['1.234', 1234],
    ['42', 42],
    ['-3,5', -3.5],
    [' 1 234,5 ', 1234.5],
  ])('"%s" → %s', (v, n) => expect(numberCell(v)).toEqual({ ok: true, value: n }));
  it('vazio, inválido, inteiro e centavos', () => {
    expect(numberCell('')).toEqual({ ok: true, value: null });
    expect(numberCell('12a')).toMatchObject({ ok: false, error: 'número inválido "12a"' });
    expect(intCell('2,5')).toMatchObject({ ok: false, error: expect.stringMatching(/inteiro/) });
    expect(intCell('38')).toEqual({ ok: true, value: 38 });
    expect(intCell('')).toEqual({ ok: true, value: null });
    expect(centsCell('420,00')).toEqual({ ok: true, value: 42000 });
    expect(centsCell('0,1')).toEqual({ ok: true, value: 10 });
    expect(centsCell('-1')).toMatchObject({ ok: false, error: expect.stringMatching(/negativo/) });
    expect(centsCell('x')).toMatchObject({ ok: false });
  });
});

describe('sim/não, listas e tarifas', () => {
  it('booleanos em português e inglês', () => {
    for (const v of ['true', 'SIM', 's', '1']) expect(boolCell(v)).toEqual({ ok: true, value: true });
    for (const v of ['false', 'não', 'nao', 'N', '0']) expect(boolCell(v)).toEqual({ ok: true, value: false });
    expect(boolCell('')).toEqual({ ok: true, value: null });
    expect(boolCell('talvez')).toMatchObject({ ok: false });
  });
  it('lista fechada sem diferenciar caixa', () => {
    expect(enumCell('IMPORT', ['import', 'export'] as const, 'fluxo')).toEqual({ ok: true, value: 'import' });
    expect(enumCell('', ['a'] as const, 'x')).toEqual({ ok: true, value: null });
    expect(enumCell('trânsito', ['import', 'export'] as const, 'fluxo')).toEqual({ ok: false, error: 'fluxo "trânsito" inválido (use import, export)' });
  });
  it('faixas de tarifa do modelo, com ponto ou vírgula', () => {
    expect(tiersCell('1-5:120.00|6+:180.00')).toEqual({
      ok: true,
      value: [
        { from: 1, to: 5, rate_cents: 12000 },
        { from: 6, to: null, rate_cents: 18000 },
      ],
    });
    expect(tiersCell('1+:90,50')).toEqual({ ok: true, value: [{ from: 1, to: null, rate_cents: 9050 }] });
    expect(tiersCell('')).toEqual({ ok: true, value: null });
    expect(tiersCell('1-5=120')).toMatchObject({ ok: false, error: expect.stringMatching(/faixa de tarifa inválida/) });
    expect(tiersCell('1-5:abc')).toMatchObject({ ok: false, error: expect.stringMatching(/tarifa inválida/) });
  });
});
