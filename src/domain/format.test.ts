import { describe, it, expect } from 'vitest';
import { fmtPct, fmtUsd, fmtBrl, fmtInt, fmtDec, fmtDays, fmtDate, DASH } from './format';

describe('format pt-BR', () => {
  // Casos obrigatórios do prompt 02
  it('formata percentuais com 1 casa', () => expect(fmtPct(0.7712)).toBe('77,1%'));
  it('mostra traço para null', () => expect(fmtPct(null)).toBe('—'));
  it('compacta dólares', () => expect(fmtUsd(82_340)).toBe('US$ 82 mil'));
  it('compacta reais em milhões', () => expect(fmtBrl(470_000)).toBe('R$ 0,47 mi'));
  it('separa milhares com ponto', () => expect(fmtInt(1366)).toBe('1.366'));
  it('formata dias', () => expect(fmtDays(2.25)).toBe('2,3 dias'));
});

describe('fmtPct', () => {
  it('aceita casas decimais', () => expect(fmtPct(0.5, 0)).toBe('50%'));
  it('mostra 100% e 0%', () => {
    expect(fmtPct(1)).toBe('100,0%');
    expect(fmtPct(0)).toBe('0,0%');
  });
  it('mostra negativos (variação a/a)', () => expect(fmtPct(-0.034)).toBe('-3,4%'));
  it('traço para undefined e NaN', () => {
    expect(fmtPct(undefined)).toBe(DASH);
    expect(fmtPct(Number.NaN)).toBe(DASH);
  });
});

describe('fmtInt e fmtDec', () => {
  it('arredonda inteiros', () => expect(fmtInt(1234.6)).toBe('1.235'));
  it('formata decimais fixos', () => expect(fmtDec(5.6789, 2)).toBe('5,68'));
  it('usa 1 casa por padrão', () => expect(fmtDec(3)).toBe('3,0'));
  it('traço para infinito', () => expect(fmtInt(Number.POSITIVE_INFINITY)).toBe(DASH));
});

describe('fmtUsd (valores em unidades de dólar, não centavos)', () => {
  it.each([
    [0, 'US$ 0'],
    [820, 'US$ 820'],
    [8_200, 'US$ 8,2 mil'],
    [82_340, 'US$ 82 mil'],
    [999_499, 'US$ 999 mil'],
    [1_250_000, 'US$ 1,3 mi'],
    [34_000_000, 'US$ 34 mi'],
    [3_400_000_000, 'US$ 3,4 bi'],
    [-82_340, '-US$ 82 mil'],
  ])('%d → %s', (v, out) => expect(fmtUsd(v)).toBe(out));
  it('sobe de unidade quando o arredondamento chega a 1.000', () => expect(fmtUsd(999_600)).toBe('US$ 1,0 mi'));
  it('traço para null', () => expect(fmtUsd(null)).toBe(DASH));
});

describe('fmtBrl (milhões a partir de R$ 100 mil, 2 casas)', () => {
  it.each([
    [950, 'R$ 950'],
    [82_000, 'R$ 82 mil'],
    [99_999, 'R$ 100 mil'],
    [100_000, 'R$ 0,10 mi'],
    [12_345_678, 'R$ 12,35 mi'],
    [2_500_000_000, 'R$ 2,50 bi'],
  ])('%d → %s', (v, out) => expect(fmtBrl(v)).toBe(out));
  it('traço para null', () => expect(fmtBrl(null)).toBe(DASH));
});

describe('fmtDays', () => {
  it('usa singular só para 1,0', () => expect(fmtDays(1)).toBe('1,0 dia'));
  it('plural para 0', () => expect(fmtDays(0)).toBe('0,0 dias'));
  it('traço para null', () => expect(fmtDays(null)).toBe(DASH));
});

describe('fmtDate (dd/MM/yyyy em America/Sao_Paulo)', () => {
  it('não desloca datas sem horário', () => expect(fmtDate('2026-11-24')).toBe('24/11/2026'));
  it('converte instante UTC para a data local', () => expect(fmtDate('2026-11-01T02:30:00Z')).toBe('31/10/2026'));
  it('aceita Date', () => expect(fmtDate(new Date('2026-11-24T12:00:00-03:00'))).toBe('24/11/2026'));
  it('traço para null e data inválida', () => {
    expect(fmtDate(null)).toBe(DASH);
    expect(fmtDate('não é data')).toBe(DASH);
  });
});
