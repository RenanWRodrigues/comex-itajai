import { describe, expect, it } from 'vitest';
import eur from '../../../tests/fixtures/bcb/ptax-eur.json';
import usd from '../../../tests/fixtures/bcb/ptax-usd.json';
import { dailyRates, olindaDate, pickClosing } from './ptax';
import { PtaxResponse } from './schema';

it('usa a última cotação do dia', () => {
  const v = pickClosing([
    { cotacaoVenda: 5.7, dataHoraCotacao: '2026-11-24 10:08:00.0' },
    { cotacaoVenda: 5.78, dataHoraCotacao: '2026-11-24 13:09:28.0' },
  ]);
  expect(v.cotacaoVenda).toBe(5.78);
});

describe('pickClosing', () => {
  it('prefere o boletim de Fechamento mesmo quando um intermediário tem o mesmo minuto', () => {
    // Real EUR fixture: the last "Intermediário" (13:06:23.597046) and the "Fechamento" (13:06:23.798289) differ.
    const day = PtaxResponse.parse(eur).value.filter((q) => q.dataHoraCotacao.startsWith('2026-11-23'));
    const c = pickClosing(day);
    expect(c.tipoBoletim).toBe('Fechamento');
    expect(c.cotacaoVenda).toBe(6.5076);
  });
  it('compara a fração dos segundos pelo valor, não pelo texto', () => {
    const v = pickClosing([
      { cotacaoVenda: 1, dataHoraCotacao: '2026-11-24 13:09:28.9' },
      { cotacaoVenda: 2, dataHoraCotacao: '2026-11-24 13:09:28.100000' },
      { cotacaoVenda: 3, dataHoraCotacao: '2026-11-24 13:09:28' },
    ]);
    expect(v.cotacaoVenda).toBe(1); // .9 s is the latest
  });
  it('recusa lista vazia', () => expect(() => pickClosing([])).toThrow(/Sem cotações/));
});

describe('dailyRates', () => {
  it('uma taxa por dia útil, em ordem, sem o feriado de 20/11', () => {
    const rates = dailyRates(PtaxResponse.parse(usd).value, 'USD');
    expect(rates.map((r) => [r.date, r.sell])).toEqual([
      ['2026-11-19', 5.8889],
      ['2026-11-23', 5.9708],
      ['2026-11-24', 5.8573],
    ]);
    expect(rates[0]).toMatchObject({ currency: 'USD', buy: 5.8883, source: 'bcb-ptax' });
  });
  it('euro: o fechamento de cada dia entre vários boletins', () => {
    expect(dailyRates(PtaxResponse.parse(eur).value, 'EUR').map((r) => r.date)).toEqual(['2026-11-23', '2026-11-24']);
  });
});

it('data no formato do Olinda', () => expect(olindaDate('2026-11-24')).toBe("'11-24-2026'"));
