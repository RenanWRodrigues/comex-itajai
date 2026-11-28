import { describe, expect, it } from 'vitest';
import { compute as scheduleReliability } from './kpis/schedule_reliability';
import { compute as transitDeviation } from './kpis/transit_deviation';
import { carrierRanking, carrierRouteMatrix, deviationHistogram, lateVessels } from './routeViews';
import { NOV, ship } from './testing/builders';

const delivered = (carrier: string, port: string, onTime: boolean) =>
  ship({ carrier_id: carrier, origin_locode: port, promised_date: '2026-11-10', delivered_at: onTime ? '2026-11-09T10:00:00-03:00' : '2026-11-12T10:00:00-03:00', teus: 2, atd: '2026-11-02T10:00:00-03:00' });

describe('carrierRouteMatrix', () => {
  it('OTD por armador × porto, só células com entregas', () => {
    const rows = [delivered('A', 'CNSHA', true), delivered('A', 'CNSHA', false), delivered('B', 'NLRTM', true), ship({ carrier_id: 'C' })];
    expect(carrierRouteMatrix(rows, NOV)).toEqual([
      { carrier: 'A', port: 'CNSHA', otd: 0.5, n: 2 },
      { carrier: 'B', port: 'NLRTM', otd: 1, n: 1 },
    ]);
  });
});

describe('carrierRanking', () => {
  it('pontualidade por armador (mesma regra do KPI), OTD e TEUs; mais pontual primeiro', () => {
    const call = (carrier: string, eta: string, ata: string, vv: string) => ship({ carrier_id: carrier, vessel_voyage: vv, eta_initial: eta, ata, atd: '2026-11-01T10:00:00-03:00', teus: 1 });
    const rows = [
      call('A', '2026-11-05T10:00:00-03:00', '2026-11-06T09:00:00-03:00', 'V1'), // on time (≤ 24 h)
      call('A', '2026-11-05T10:00:00-03:00', '2026-11-06T09:00:00-03:00', 'V1'), // same call
      call('B', '2026-11-05T10:00:00-03:00', '2026-11-06T11:00:00-03:00', 'V2'), // late
    ];
    const r = carrierRanking(rows, NOV);
    expect(r.map((x) => [x.carrier, x.reliability, x.calls, x.teus])).toEqual([
      ['A', 1, 1, 2],
      ['B', 0, 1, 1],
    ]);
    expect(r[0]!.reliability).toBe(scheduleReliability(rows.slice(0, 2), NOV).value);
  });
});

describe('deviationHistogram', () => {
  it('desvio real − contratado das chegadas do período em faixas de 1 dia', () => {
    const arr = (transitDays: number, contract: number | null) =>
      ship({ atd: '2026-11-01T00:00:00-03:00', ata: new Date(Date.parse('2026-11-01T00:00:00-03:00') + transitDays * 86_400_000).toISOString(), contract_transit_days: contract });
    const rows = [arr(10, 9), arr(10.5, 9), arr(8, 9), arr(12, 9), arr(11, null)];
    expect(deviationHistogram(rows, NOV)).toEqual([
      { from: -1, to: 0, count: 1 },
      { from: 0, to: 1, count: 0 },
      { from: 1, to: 2, count: 2 },
      { from: 2, to: 3, count: 0 },
      { from: 3, to: 4, count: 1 },
    ]);
    // same selection as the KPI: rows without contract are left out
    expect(deviationHistogram(rows, NOV).reduce((a, b) => a + b.count, 0)).toBe(transitDeviation(rows, NOV).n);
    expect(deviationHistogram([], NOV)).toEqual([]);
  });
});

describe('lateVessels', () => {
  it('escalas com ATA > ETA inicial + 24 h, uma por navio/viagem com o ETA mais cedo', () => {
    const rows = [
      ship({ carrier_id: 'A', vessel_voyage: 'MV X 01', origin_locode: 'CNSHA', eta_initial: '2026-11-05T10:00:00-03:00', ata: '2026-11-08T10:00:00-03:00' }),
      ship({ carrier_id: 'A', vessel_voyage: 'MV X 01', origin_locode: 'CNSHA', eta_initial: '2026-11-04T10:00:00-03:00', ata: '2026-11-08T10:00:00-03:00' }),
      ship({ carrier_id: 'B', vessel_voyage: 'MV Y 02', origin_locode: 'NLRTM', eta_initial: '2026-11-05T10:00:00-03:00', ata: '2026-11-06T09:00:00-03:00' }), // 23 h: on time
      ship({ carrier_id: 'C', vessel_voyage: null, origin_locode: 'USHOU', eta_initial: '2026-11-05T10:00:00-03:00', ata: '2026-11-07T10:00:00-03:00' }),
    ];
    rows[3]!.booking_ref = 'BK-9';
    expect(lateVessels(rows, NOV)[1]!.booking_ref).toBe('BK-9');
    expect(lateVessels(rows, NOV).map((v) => [v.vessel_voyage, v.port, v.delay_hours, v.bookings])).toEqual([
      ['MV X 01', 'CNSHA', 96, 2],
      [null, 'USHOU', 48, 1],
    ]);
  });
});
