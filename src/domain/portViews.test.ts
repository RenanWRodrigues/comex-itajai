import { describe, expect, it } from 'vitest';
import { portMonths, portName, portRanking, portSummary } from './portViews';
import type { PortCallRow } from './types';

const c = (port_locode: string, arrived: string, berthed: string | null, unberthed: string | null, cargo_tonnes: number | null = 1000): PortCallRow & { port_locode: string } => ({
  port_locode,
  arrived_at: arrived,
  berthed_at: berthed,
  unberthed_at: unberthed,
  cargo_tonnes,
});

const rows = [
  c('BRITJ', '2026-10-01T00:00:00-03:00', '2026-10-01T12:00:00-03:00', '2026-10-02T12:00:00-03:00', 3000), // wait 12 h, stay 24 h
  c('BRITJ', '2026-10-10T00:00:00-03:00', '2026-10-11T12:00:00-03:00', '2026-10-12T00:00:00-03:00', 1000), // wait 36 h, stay 12 h
  c('BRNVT', '2026-11-01T00:00:00-03:00', '2026-11-01T06:00:00-03:00', '2026-11-01T18:00:00-03:00', 2000), // wait 6 h
  c('BRPNG', '2026-10-05T00:00:00-03:00', '2026-10-06T00:00:00-03:00', '2026-10-07T00:00:00-03:00', 4000), // wait 24 h
  c('BRITJ', '2026-11-20T00:00:00-03:00', null, null), // still waiting
];
const P = { from: '2026-10-01', to: '2026-11-30' };

describe('portViews', () => {
  it('células porto × mês com escalas, espera, tempo atracado e carga; mês sem escala fica zerado', () => {
    const m = portMonths(rows, ['BRITJ', 'BRIOA'], ['2026-10', '2026-11']);
    expect(m).toEqual([
      { port: 'BRITJ', ym: '2026-10', calls: 2, wait_hours: 24, stay_hours: 18, tonnes: 4000 },
      { port: 'BRITJ', ym: '2026-11', calls: 0, wait_hours: null, stay_hours: null, tonnes: 0 },
      { port: 'BRIOA', ym: '2026-10', calls: 0, wait_hours: null, stay_hours: null, tonnes: 0 },
      { port: 'BRIOA', ym: '2026-11', calls: 0, wait_hours: null, stay_hours: null, tonnes: 0 },
    ]);
  });

  it('KPIs: atracações, espera média e p90 em horas, tempo atracado e participação do complexo', () => {
    const s = portSummary(rows, P);
    expect(s).toMatchObject({ calls: 4, tonnes: 10_000, complex_share: 0.6 });
    expect(s.wait_hours).toBeCloseTo((12 + 36 + 6 + 24) / 4);
    expect(s.stay_hours).toBeCloseTo((24 + 12 + 12 + 24) / 4);
    expect(s.wait_p90_hours).toBeGreaterThan(24);
    expect(portSummary([], P)).toEqual({ calls: 0, wait_hours: null, wait_p90_hours: null, stay_hours: null, tonnes: 0, complex_share: null });
  });

  it('ranking dos portos do Sul por carga, só os que tiveram escala', () => {
    expect(portRanking(rows, P).map((r) => [r.name, r.tonnes, r.share])).toEqual([
      ['Itajaí', 4000, 0.4],
      ['Paranaguá', 4000, 0.4],
      ['Navegantes', 2000, 0.2],
    ]);
    expect(portName('BRPNG')).toBe('Paranaguá');
    expect(portName('XXXXX')).toBe('XXXXX');
  });
});
