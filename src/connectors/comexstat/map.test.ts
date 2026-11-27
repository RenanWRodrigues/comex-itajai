import { describe, expect, it } from 'vitest';
import general from '../../../tests/fixtures/comexstat/general-import-itajai.json';
import cities from '../../../tests/fixtures/comexstat/cities-itajai-navegantes.json';
import { nameLookup } from './codes';
import { codeOf, mapGeneral, mergeByKey, parseNumber, type MapIssue } from './map';
import { GeneralResponse } from './schema';

it('converte números em texto, mês e chaves', () => {
  const rows = mapGeneral(
    {
      data: {
        list: [{ year: '2026', monthNumber: '10', country: 'China', headingCode: '8517', via: 'MARITIMA', metricFOB: '123456', metricKG: '7890' }],
      },
    } as never,
    { flow: 'import' },
  );
  expect(rows[0]).toMatchObject({ ym: '2026-10', flow: 'import', fob_usd: 123456, kg: 7890 });
});

it('descarta linhas sem métrica e registra problema de qualidade', () => {
  const issues: unknown[] = [];
  mapGeneral({ data: { list: [{ year: '2026', monthNumber: '10' }] } } as never, { flow: 'export', onIssue: (i) => issues.push(i) });
  expect(issues).toHaveLength(1);
});

describe('mapGeneral', () => {
  const lookups = {
    country: nameLookup([['China', 'CHN']]),
    via: nameLookup([['MARITIMA', '01']]),
    uf: nameLookup([['Santa Catarina', 'SC']]),
    city: nameLookup([['Itajaí - SC', '4208203']]),
  };

  it('converte a fixture real com códigos de país, via, UF e SH4', () => {
    const rows = mapGeneral(GeneralResponse.parse(general), { flow: 'import', scope: 'urf_detail', lookups, fixed: { urf: '0927800' } });
    expect(rows.length).toBe(general.data.list.length);
    const china = rows.find((r) => r.country_iso3 === 'CHN' && r.ym === '2026-10')!;
    expect(china).toMatchObject({ scope: 'urf_detail', sh4: '8517', via: '01', uf: 'SC', urf: '0927800', municipality: null });
    expect(china.fob_usd).toBeGreaterThan(0);
    expect(china.freight_usd).not.toBeNull();
  });

  it('município vem pelo nome e vira código; colunas fixas da consulta prevalecem', () => {
    const rows = mapGeneral(GeneralResponse.parse(cities), { flow: 'export', scope: 'city_detail', lookups, fixed: { uf: 'SC' } });
    expect(new Set(rows.map((r) => r.municipality))).toEqual(new Set(['4208203']));
    expect(rows.every((r) => r.uf === 'SC' && r.freight_usd === null)).toBe(true);
  });

  it('nome sem código vira null e é reportado uma vez só', () => {
    const issues: MapIssue[] = [];
    const resp = {
      data: {
        list: [
          { year: '2026', monthNumber: '9', country: 'Atlântida', metricFOB: '1', metricKG: '1' },
          { year: '2026', monthNumber: '10', country: 'Atlântida', metricFOB: '2', metricKG: '2' },
        ],
      },
    };
    const rows = mapGeneral(resp as never, { flow: 'import', lookups, onIssue: (i) => issues.push(i) });
    expect(rows.map((r) => [r.ym, r.country_iso3])).toEqual([
      ['2026-09', null],
      ['2026-10', null],
    ]);
    expect(issues).toEqual([{ entity: 'comex_monthly', rule: 'country_sem_codigo', entity_key: 'Atlântida', message: 'Comex Stat: país "Atlântida" sem código conhecido.' }]);
  });

  it('descarta mês inválido e kg ausente, dizendo o motivo', () => {
    const issues: MapIssue[] = [];
    mapGeneral(
      {
        data: {
          list: [
            { year: '2026', monthNumber: '13', metricFOB: '1', metricKG: '1' },
            { year: '2026', monthNumber: '10', metricFOB: '1' },
          ],
        },
      } as never,
      { flow: 'import', onIssue: (i) => issues.push(i) },
    );
    expect(issues.map((i) => i.message)).toEqual([
      'Comex Stat: linha sem mês descartada (2026-13).',
      'Comex Stat: linha sem kg descartada (2026-10).',
    ]);
  });
});

describe('mergeByKey', () => {
  it('soma linhas que caem na mesma chave (países sem ISO viram um só null)', () => {
    const noIso = (n: string) => (n === 'China' ? 'CHN' : ['A Designar', 'Provisão de Navios e Aeronaves'].includes(n) ? null : undefined);
    const resp = {
      data: {
        list: [
          { year: '2026', monthNumber: '10', country: 'A Designar', metricFOB: '10', metricKG: '1', metricFreight: '1' },
          { year: '2026', monthNumber: '10', country: 'Provisão de Navios e Aeronaves', metricFOB: '5', metricKG: '2' },
          { year: '2026', monthNumber: '10', country: 'China', metricFOB: '100', metricKG: '50' },
        ],
      },
    };
    const merged = mergeByKey(mapGeneral(resp as never, { flow: 'import', scope: 'br_country', lookups: { country: noIso } }));
    expect(merged.map((r) => [r.country_iso3, r.fob_usd, r.kg, r.freight_usd])).toEqual([
      [null, 15, 3, 1],
      ['CHN', 100, 50, null],
    ]);
  });
});

describe('parseNumber e codeOf', () => {
  it.each([
    ['123456', 123456],
    ['1.234,56', 1234.56],
    ['12,5', 12.5],
    ['7.5', 7.5],
    [' 42 ', 42],
    [10, 10],
    ['', null],
    ['abc', null],
    [null, null],
    [Number.NaN, null],
  ])('%s → %s', (v, out) => expect(parseNumber(v)).toBe(out));

  it('tira o código do rótulo "código - nome"', () => {
    expect(codeOf('0927800 - ITAJAI')).toBe('0927800');
    expect(codeOf('ITAJAI')).toBe('ITAJAI');
    expect(codeOf(null)).toBeNull();
  });
});
