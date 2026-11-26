import { describe, expect, it } from 'vitest';
import { aggregateRoutes, counterpart, worstRoute, type RouteAgg } from './routes';
import { NOV, ship } from './testing/builders';

const imp = (o: Parameters<typeof ship>[0]) => ship({ flow: 'import', origin_locode: 'CNSHA', dest_locode: 'BRITJ', ...o });

describe('counterpart', () => {
  it('é a origem na importação e o destino na exportação', () => {
    expect(counterpart(imp({}))).toBe('CNSHA');
    expect(counterpart(ship({ flow: 'export', origin_locode: 'BRNVT', dest_locode: 'NLRTM' }))).toBe('NLRTM');
  });
});

describe('aggregateRoutes', () => {
  const rows = [
    imp({
      teus: 4,
      atd: '2026-11-02T10:00:00-03:00',
      ata: '2026-11-20T10:00:00-03:00', // 18 days, contract 15 → +3
      contract_transit_days: 15,
      promised_date: '2026-11-25',
      delivered_at: '2026-11-24T10:00:00-03:00',
    }),
    imp({
      teus: 2,
      atd: '2026-11-03T10:00:00-03:00',
      ata: '2026-11-23T10:00:00-03:00', // 20 days, no contract
      promised_date: '2026-11-25',
      delivered_at: '2026-11-27T10:00:00-03:00',
    }),
    ship({ flow: 'export', origin_locode: 'BRITJ', dest_locode: 'CNSHA', teus: 1, atd: '2026-11-10T10:00:00-03:00' }),
    ship({ flow: 'export', origin_locode: 'BRNVT', dest_locode: 'NLRTM', teus: 8, atd: '2026-10-01T10:00:00-03:00' }),
  ];

  it('agrega por porto estrangeiro, juntando importação e exportação', () => {
    const [sha, rtm] = aggregateRoutes(rows, NOV);
    expect(sha).toMatchObject<Partial<RouteAgg>>({
      port: 'CNSHA',
      imports: 2,
      exports: 1,
      teus: 7,
      otd: 0.5,
      otd_n: 2,
      transit_days: 19,
      contract_days: 15,
      deviation_days: 3,
      transit_n: 2,
    });
    // NLRTM departed in October: no TEUs or KPIs in November.
    expect(rtm).toMatchObject({ port: 'NLRTM', teus: 0, otd: null, transit_days: null, contract_days: null });
  });

  it('ordena por TEUs e depois pelo código', () => {
    const r = aggregateRoutes(
      [ship({ origin_locode: 'SGSIN', teus: 0 }), ship({ origin_locode: 'DEHAM', teus: 0 })],
      NOV,
    );
    expect(r.map((x) => x.port)).toEqual(['DEHAM', 'SGSIN']);
  });

  it('lista vazia → nenhuma rota', () => expect(aggregateRoutes([], NOV)).toEqual([]));
});

describe('worstRoute', () => {
  const r = (port: string, otd: number | null, teus: number) => ({ port, otd, teus }) as RouteAgg;
  it('é a de menor OTD; empate vai para a de mais TEUs e depois o código', () => {
    expect(worstRoute([r('A', 0.9, 1), r('B', 0.6, 1), r('C', 0.6, 5)])!.port).toBe('C');
    expect(worstRoute([r('B', 0.6, 1), r('A', 0.6, 1)])!.port).toBe('A');
  });
  it('ignora rotas sem OTD e devolve null se nenhuma tiver', () => {
    expect(worstRoute([r('A', null, 9), r('B', 0.99, 1)])!.port).toBe('B');
    expect(worstRoute([r('A', null, 9)])).toBeNull();
    expect(worstRoute([])).toBeNull();
  });
});
