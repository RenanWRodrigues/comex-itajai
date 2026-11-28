import { describe, expect, it } from 'vitest';
import { firstOfMonthBack, towerFiltersFrom, towerQuery } from './towerFilters';

describe('towerFiltersFrom', () => {
  it('lê fluxo, período e armador da URL', () => {
    expect(towerFiltersFrom({ flow: 'import', period: '30', carrier: 'A' }, ['A', 'B'])).toEqual({ flow: 'import', period: 30, carrier: 'A' });
    expect(towerFiltersFrom({ flow: ['export', 'import'], period: '180' })).toEqual({ flow: 'export', period: 180, carrier: null });
  });
  it('qualquer valor inválido volta ao padrão (a página nunca quebra por causa da URL)', () => {
    expect(towerFiltersFrom({ flow: 'both', period: '7', carrier: 'Z' }, ['A'])).toEqual({ flow: 'all', period: 90, carrier: null });
    expect(towerFiltersFrom({ carrier: '<script>' })).toEqual({ flow: 'all', period: 90, carrier: null });
    expect(towerFiltersFrom({})).toEqual({ flow: 'all', period: 90, carrier: null });
  });
});

describe('towerQuery', () => {
  it('omite os padrões', () => {
    expect(towerQuery({ flow: 'all', period: 90, carrier: null })).toBe('');
    expect(towerQuery({ flow: 'import', period: 30, carrier: 'A' })).toBe('?flow=import&period=30&carrier=A');
  });
  it('ida e volta pela URL', () => {
    const f = { flow: 'export' as const, period: 180 as const, carrier: 'C' };
    expect(towerFiltersFrom(Object.fromEntries(new URLSearchParams(towerQuery(f))))).toEqual(f);
  });
});

describe('firstOfMonthBack', () => {
  it('primeiro dia do mês N meses antes, inclusive virando o ano', () => {
    expect(firstOfMonthBack('2026-11-24', 5)).toBe('2026-06-01');
    expect(firstOfMonthBack('2026-02-10', 5)).toBe('2025-09-01');
    expect(firstOfMonthBack('2026-01-31', 0)).toBe('2026-01-01');
    expect(firstOfMonthBack('2026-03-01', 14)).toBe('2025-01-01');
  });
});
