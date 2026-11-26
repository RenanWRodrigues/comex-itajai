import { describe, expect, it } from 'vitest';
import { buildHeadline, periodLabel, routeLede, worstRoute } from './headline';
import type { RouteAgg } from './routes';

it('monta o achado com OTIF e demurrage em pt-BR', () => {
  expect(buildHeadline({ otif: 0.771, dd_cost: 82_000 }, { days: 90 }).title).toBe('OTIF de 77,1% e US$ 82 mil em demurrage');
});

describe('buildHeadline', () => {
  it('usa o OTD quando não há OTIF', () => {
    expect(buildHeadline({ otif: null, otd: 0.9, dd_cost: 1_250_000 }, { days: 30 }).title).toBe(
      'OTD de 90,0% e US$ 1,3 mi em demurrage',
    );
  });
  it('só demurrage, só OTIF e nada', () => {
    expect(buildHeadline({ dd_cost: 0 }, { days: 30 }).title).toBe('US$ 0 em demurrage');
    expect(buildHeadline({ otif: 1 }, { days: 30 }).title).toBe('OTIF de 100,0%');
    expect(buildHeadline({}, { days: 30 }).title).toBe('Sem dados de desempenho no período');
  });
  it('traz o período e o fluxo', () => {
    expect(buildHeadline({}, { days: 90, flow: 'import' }).period).toBe('nos últimos 90 dias · importação');
    expect(periodLabel({ days: 1 })).toBe('no último dia');
    expect(periodLabel({ days: 180, flow: 'all' })).toBe('nos últimos 180 dias');
    expect(periodLabel({ days: 30, flow: 'export' })).toBe('nos últimos 30 dias · exportação');
  });
});

describe('routeLede', () => {
  const route = (o: Partial<RouteAgg>): RouteAgg => ({
    port: 'CNSHA',
    imports: 1,
    exports: 0,
    teus: 10,
    otd: 0.62,
    otd_n: 5,
    transit_days: 40,
    contract_days: 36,
    deviation_days: 4.1,
    transit_n: 5,
    ...o,
  });
  it('descreve a pior rota com o nome do porto', () => {
    expect(routeLede(route({}), { CNSHA: 'Xangai' })).toBe(
      'Pior rota: Xangai, com OTD de 62,0% e trânsito 4,1 dias acima do contratado',
    );
  });
  it('usa o código quando falta o nome e diz "abaixo" quando é mais rápido', () => {
    expect(routeLede(route({ deviation_days: -1 }))).toBe('Pior rota: CNSHA, com OTD de 62,0% e trânsito 1,0 dia abaixo do contratado');
  });
  it('omite o trânsito sem desvio relevante', () => {
    expect(routeLede(route({ deviation_days: null }))).toBe('Pior rota: CNSHA, com OTD de 62,0%');
    expect(routeLede(route({ deviation_days: 0.01 }))).toBe('Pior rota: CNSHA, com OTD de 62,0%');
  });
  it('null sem rota ou sem OTD', () => {
    expect(routeLede(null)).toBeNull();
    expect(routeLede(route({ otd: null }))).toBeNull();
  });
  it('worstRoute é reexportado aqui para a página', () => {
    expect(worstRoute([route({ port: 'A', otd: 0.9 }), route({ port: 'B', otd: 0.5 })])!.port).toBe('B');
  });
});
