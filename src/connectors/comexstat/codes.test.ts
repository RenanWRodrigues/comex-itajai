import { describe, expect, it } from 'vitest';
import filtersUrf from '../../../tests/fixtures/comexstat/filters-urf.json';
import filtersState from '../../../tests/fixtures/comexstat/filters-state.json';
import { cityCode, codeByName, nameLookup, normalizeName, pickItajaiUrf } from './codes';
import { FilterValuesResponse } from './schema';

const urfs = FilterValuesResponse.parse(filtersUrf);

describe('pickItajaiUrf', () => {
  it('entre as várias URFs "ITAJAI" escolhe a que tem movimento', () => {
    const itajai = urfs.filter((u) => /ITAJAI/.test(u.text)).map((u) => u.id);
    expect(itajai.length).toBeGreaterThan(1); // real fixture: there is more than one
    const fob = new Map(itajai.map((id, i) => [id, i === itajai.length - 1 ? 13_000_000_000 : 0]));
    expect(pickItajaiUrf(urfs, fob).code).toBe(itajai.at(-1));
  });
  it('com uma só candidata não precisa de movimento', () => {
    expect(pickItajaiUrf([{ id: '1', text: '1 - ALF - ITAJAÍ' }], new Map()).code).toBe('1');
  });
  it('falha se não houver candidata ou se o movimento não desempatar', () => {
    expect(() => pickItajaiUrf([{ id: '1', text: 'SANTOS' }], new Map())).toThrow(/Nenhuma URF/);
    const two = [
      { id: '1', text: 'ITAJAI' },
      { id: '2', text: 'ITAJAI' },
    ];
    expect(() => pickItajaiUrf(two, new Map())).toThrow(/ambígua/);
    expect(() => pickItajaiUrf(two, new Map([['1', 5], ['2', 5]]))).toThrow(/ambígua/);
  });
});

describe('códigos por nome', () => {
  it('UF de SC pela tabela de filtros (código próprio do Comex Stat, não o do IBGE)', () => {
    // Comex Stat codes states its own way: SC = 44; 42 (IBGE's SC) is Paraná there.
    const states = FilterValuesResponse.parse(filtersState);
    expect(codeByName(states, 'santa catarina')).toBe('44');
    expect(codeByName(states, 'Paraná')).toBe('42');
    expect(() => codeByName([], 'Atlântida')).toThrow(/não encontrado/);
  });
  it('município com UF, sem diferenciar acento', () => {
    expect(cityCode([{ id: '4208203', text: 'Itajaí - SC' }], 'Itajai', 'sc')).toEqual({ code: '4208203', label: 'Itajaí - SC' });
    expect(() => cityCode([{ id: '1', text: 'Itajaí - SP' }], 'Itajaí', 'SC')).toThrow(/não encontrado/);
  });
  it('normaliza acentos, espaços e caixa', () => {
    expect(normalizeName('  Países   Baixos (Holanda) ')).toBe('PAISES BAIXOS (HOLANDA)');
    const look = nameLookup([['Países Baixos (Holanda)', 'NLD']]);
    expect(look('paises baixos (holanda)')).toBe('NLD');
    expect(look('Bélgica')).toBeUndefined();
  });
});
