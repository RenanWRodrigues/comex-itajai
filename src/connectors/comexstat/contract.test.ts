/** Recorded fixtures (tests/fixtures/comexstat) still match the schemas — catches format changes of the API. */
import { describe, expect, it } from 'vitest';
import general from '../../../tests/fixtures/comexstat/general-import-itajai.json';
import exportBr from '../../../tests/fixtures/comexstat/general-export-brasil-pais.json';
import importUrf from '../../../tests/fixtures/comexstat/general-import-brasil-urf.json';
import cities from '../../../tests/fixtures/comexstat/cities-itajai-navegantes.json';
import updated from '../../../tests/fixtures/comexstat/dates-updated.json';
import details from '../../../tests/fixtures/comexstat/details.json';
import metrics from '../../../tests/fixtures/comexstat/metrics.json';
import filtersUrf from '../../../tests/fixtures/comexstat/filters-urf.json';
import filtersState from '../../../tests/fixtures/comexstat/filters-state.json';
import countries from '../../../tests/fixtures/comexstat/tables-countries.json';
import country160 from '../../../tests/fixtures/comexstat/country-160.json';
import ways from '../../../tests/fixtures/comexstat/tables-ways.json';
import ufs from '../../../tests/fixtures/comexstat/tables-uf.json';
import citiesTable from '../../../tests/fixtures/comexstat/tables-cities-itajai.json';
import {
  CitiesTable,
  CountriesTable,
  CountryDetail,
  DatesUpdatedResponse,
  FilterValuesResponse,
  GeneralResponse,
  ListResponse,
  MetricsResponse,
  UfTable,
  WaysTable,
} from './schema';

it('fixture gravada continua válida no schema', () => {
  expect(() => GeneralResponse.parse(general)).not.toThrow();
});

describe('contrato do Comex Stat', () => {
  it('consultas de /general e /cities', () => {
    for (const f of [general, exportBr, importUrf, cities]) expect(GeneralResponse.safeParse(f).success).toBe(true);
  });

  it('descoberta: atualização, detalhamentos e métricas com os nomes que o conector usa', () => {
    expect(DatesUpdatedResponse.parse(updated).data.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const d = ListResponse.parse(details).data.list.map((x) => x.filter);
    expect(d).toEqual(expect.arrayContaining(['country', 'state', 'urf', 'via', 'heading', 'ncm']));
    const m = MetricsResponse.parse(metrics).data.list.map((x) => x.id);
    expect(m).toEqual(expect.arrayContaining(['metricFOB', 'metricKG', 'metricFreight']));
  });

  it('valores de filtro vêm aninhados ([[…]]) e saem achatados', () => {
    const urfs = FilterValuesResponse.parse(filtersUrf);
    expect(urfs.length).toBeGreaterThan(100);
    expect(urfs.filter((u) => /ITAJAI/.test(u.text)).length).toBeGreaterThanOrEqual(1);
    expect(FilterValuesResponse.parse(filtersState).find((s) => s.text === 'Santa Catarina')).toBeDefined();
  });

  it('tabelas auxiliares', () => {
    expect(CountriesTable.parse(countries).data.list.length).toBeGreaterThan(200);
    expect(CountryDetail.parse(country160).data.coPaisIsoa3).toBe('CHN');
    expect(WaysTable.parse(ways).data.find((w) => w.text === 'MARITIMA')?.id).toBe('01');
    expect(UfTable.parse(ufs).data.find((u) => u.uf === 'SC')?.text).toBe('Santa Catarina');
    expect(CitiesTable.parse(citiesTable).data[0]!.text).toBe('Itajaí - SC');
  });

  it('as linhas trazem só os detalhes pedidos, com métricas em texto', () => {
    const row = GeneralResponse.parse(general).data.list[0]!;
    expect(Object.keys(row)).toEqual(expect.arrayContaining(['year', 'monthNumber', 'country', 'headingCode', 'via', 'metricFOB', 'metricKG']));
    expect(typeof row.metricFOB).toBe('string');
    const city = GeneralResponse.parse(cities).data.list[0]!;
    expect(city.noMunMinsgUf).toBe('Itajaí - SC');
  });

  it('recusa uma resposta em outro formato', () => {
    expect(GeneralResponse.safeParse({ data: [{ year: 2026 }] }).success).toBe(false);
    expect(GeneralResponse.safeParse({ data: { list: [{ monthNumber: '10' }] } }).success).toBe(false);
  });
});
