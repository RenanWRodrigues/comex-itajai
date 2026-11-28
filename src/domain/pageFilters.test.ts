import { describe, expect, it } from 'vitest';
import { brasilFiltersFrom, brasilQuery, DEFAULT_BRASIL, DEFAULT_PORTO, portoFiltersFrom, portoQuery, prazosFiltersFrom, prazosQuery, rotasFiltersFrom, rotasQuery } from './pageFilters';

describe('filtros de /brasil', () => {
  it('lê fluxo, recorte, ano, mês e SH2; inválido volta ao padrão', () => {
    expect(brasilFiltersFrom({ flow: 'export', recorte: 'urf-itajai', ano: '2026', mes: '10', sh2: '84' })).toEqual({ flow: 'export', recorte: 'urf-itajai', year: 2026, month: 10, sh2: '84' });
    expect(brasilFiltersFrom({ flow: 'x', recorte: 'lua', ano: '20', mes: '13', sh2: '8471' })).toEqual(DEFAULT_BRASIL);
    expect(brasilFiltersFrom({})).toEqual(DEFAULT_BRASIL);
  });
  it('ida e volta pela URL, padrões omitidos', () => {
    expect(brasilQuery(DEFAULT_BRASIL)).toBe('');
    const f = { flow: 'export' as const, recorte: 'sc' as const, year: 2025, month: 12, sh2: '27' };
    expect(brasilFiltersFrom(Object.fromEntries(new URLSearchParams(brasilQuery(f))))).toEqual(f);
  });
});

describe('filtros de /porto', () => {
  it('meses e portos de comparação (só os da lista, sem repetir)', () => {
    expect(portoFiltersFrom({ meses: '6', portos: 'BRPNG,BRIOA,BRPNG,XXXXX' })).toEqual({ months: 6, compare: ['BRPNG', 'BRIOA'] });
    expect(portoFiltersFrom({ portos: '' })).toEqual({ months: 12, compare: [] });
    expect(portoFiltersFrom({ meses: '7' })).toEqual(DEFAULT_PORTO);
  });
  it('ida e volta pela URL', () => {
    expect(portoQuery(DEFAULT_PORTO)).toBe('');
    expect(portoQuery({ months: 24, compare: [] })).toBe('?meses=24&portos=');
    const f = { months: 6 as const, compare: ['BRPNG', 'BRIOA'] };
    expect(portoFiltersFrom(Object.fromEntries(new URLSearchParams(portoQuery(f))))).toEqual(f);
  });
});

describe('filtros de /rotas e /prazos', () => {
  it('porto (UN/LOCODE) e embarque somam-se aos filtros da torre', () => {
    expect(rotasFiltersFrom({ flow: 'import', period: '30', port: 'CNSHA' })).toEqual({ flow: 'import', period: 30, carrier: null, port: 'CNSHA' });
    expect(rotasFiltersFrom({ port: 'cnsha' }).port).toBeNull();
    expect(prazosFiltersFrom({ embarque: 'BK-2026-0001' }).booking).toBe('BK-2026-0001');
    expect(prazosFiltersFrom({ embarque: '<x>' }).booking).toBeNull();
  });
  it('ida e volta pela URL', () => {
    const r = { flow: 'export' as const, period: 180 as const, carrier: 'A', port: 'NLRTM' };
    expect(rotasFiltersFrom(Object.fromEntries(new URLSearchParams(rotasQuery(r))))).toEqual(r);
    const p = { flow: 'all' as const, period: 90 as const, carrier: null, booking: 'BK-1' };
    expect(prazosQuery(p)).toBe('?embarque=BK-1');
    expect(prazosFiltersFrom(Object.fromEntries(new URLSearchParams(prazosQuery(p))))).toEqual(p);
  });
});
