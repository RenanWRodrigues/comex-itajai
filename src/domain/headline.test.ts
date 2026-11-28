import { describe, expect, it } from 'vitest';
import { buildHeadline, periodLabel, routeLede, worstRoute, tradeHeadline, ytdText, portHeadline } from './headline';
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

describe('tradeHeadline', () => {
  const base = { flow: 'import' as const, fob: 210e9, shareItajai: 0.032, leader: 'China', periodText: 'jan–out/2026' };
  it('URF Itajaí: participação no Brasil e o maior parceiro', () => {
    expect(tradeHeadline({ ...base, recorte: 'urf-itajai' })).toEqual({ title: 'Itajaí responde por 3,2% das importações do Brasil; China lidera', highlight: '3,2%' });
  });
  it('outros recortes: valor do período; plural para os municípios; exportação', () => {
    expect(tradeHeadline({ ...base, recorte: 'brasil' })).toEqual({ title: 'O Brasil importou US$ 210 bi em jan–out/2026; China lidera', highlight: 'US$ 210 bi' });
    expect(tradeHeadline({ ...base, recorte: 'municipios', flow: 'export', fob: 3.4e9, leader: null }).title).toBe('Itajaí e Navegantes exportaram US$ 3,4 bi em jan–out/2026');
    expect(tradeHeadline({ ...base, recorte: 'urf-itajai', shareItajai: null }).title).toBe('O porto de Itajaí (URF) importou US$ 210 bi em jan–out/2026; China lidera');
  });
  it('sem dados', () => {
    expect(tradeHeadline({ ...base, recorte: 'sc', fob: null })).toEqual({ title: 'Sem dados do Comex Stat para Santa Catarina em jan–out/2026', highlight: null });
    expect(tradeHeadline({ ...base, recorte: 'brasil', fob: null }).title).toBe('Sem dados do Comex Stat para o Brasil em jan–out/2026');
  });
  it('ytdText', () => {
    expect(ytdText(2026, 10)).toBe('jan–out/2026');
    expect(ytdText(2026, 1)).toBe('jan/2026');
  });
});

describe('portHeadline', () => {
  it('compara os dois últimos meses com dados', () => {
    expect(portHeadline([{ ym: '2026-09', wait_hours: 12 }, { ym: '2026-10', wait_hours: 18.2 }])).toEqual({ title: 'Espera média para atracar em Itajaí subiu para 18 h em outubro', highlight: '18 h' });
    expect(portHeadline([{ ym: '2026-09', wait_hours: 20 }, { ym: '2026-10', wait_hours: null }, { ym: '2026-11', wait_hours: 9 }])!.title).toBe('Espera média para atracar em Itajaí caiu para 9 h em novembro');
    expect(portHeadline([{ ym: '2026-09', wait_hours: 10 }, { ym: '2026-10', wait_hours: 10.2 }])!.title).toContain('ficou em 10 h');
  });
  it('menos de dois meses com dados → null', () => {
    expect(portHeadline([{ ym: '2026-10', wait_hours: 10 }])).toBeNull();
    expect(portHeadline([])).toBeNull();
  });
});
