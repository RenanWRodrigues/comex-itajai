import { describe, expect, it } from 'vitest';
import { meta as otd } from './otd';
import { meta as rollover } from './rollover_rate';
import { meta as dwell } from './dwell_time';
import { kpiTone, toneBand } from './tone';

describe('kpiTone', () => {
  it('maior melhor: na meta é good, até 7 p.p. abaixo é warn, além disso bad', () => {
    expect(kpiTone(otd, 0.95)).toBe('good');
    expect(kpiTone(otd, 0.99)).toBe('good');
    expect(kpiTone(otd, 0.9)).toBe('warn');
    expect(kpiTone(otd, 0.88)).toBe('warn'); // exatamente 7 p.p. (sem erro de ponto flutuante)
    expect(kpiTone(otd, 0.8799)).toBe('bad');
    expect(kpiTone(otd, 0)).toBe('bad');
  });

  it('menor melhor: rolagem até 5% é good, até 12% warn, acima bad', () => {
    expect(kpiTone(rollover, 0)).toBe('good');
    expect(kpiTone(rollover, 0.05)).toBe('good');
    expect(kpiTone(rollover, 0.12)).toBe('warn');
    expect(kpiTone(rollover, 0.13)).toBe('bad');
  });

  it('sem meta ou sem valor é ref', () => {
    expect(kpiTone(dwell, 3)).toBe('ref');
    expect(kpiTone(otd, null)).toBe('ref');
    expect(kpiTone(otd, Number.NaN)).toBe('ref');
  });

  it('faixa ajustável por KPI e padrão de 10% da meta fora de percentuais', () => {
    const days = { unit: 'days', better: 'lower', target: 10 } as const;
    expect(toneBand(days)).toBe(1);
    expect(kpiTone(days, 11)).toBe('warn');
    expect(kpiTone(days, 11.5)).toBe('bad');
    expect(kpiTone({ ...days, toneBand: 3 }, 12.5)).toBe('warn');
    expect(kpiTone({ ...otd, toneBand: 0.02 }, 0.92)).toBe('bad');
    expect(toneBand(dwell)).toBeNull();
  });
});
