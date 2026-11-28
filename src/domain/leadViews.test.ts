import { describe, expect, it } from 'vitest';
import { compute as stageBreakdown } from './kpis/stage_breakdown';
import { shipmentStages, slowestShipments, stageWeekGrid, weekStart, weeksOf } from './leadViews';
import { NOV, ship } from './testing/builders';

describe('semanas', () => {
  it('segunda-feira da semana local e semanas que tocam o período', () => {
    expect(weekStart('2026-11-04')).toBe('2026-11-02'); // Wednesday → Monday
    expect(weekStart('2026-11-02')).toBe('2026-11-02');
    expect(weekStart('2026-11-01')).toBe('2026-10-26'); // Sunday → previous Monday
    const w = weeksOf('2026-11-01', '2026-11-16');
    expect(w.map((x) => [x.from, x.to, x.label])).toEqual([
      ['2026-10-26', '2026-11-01', '26/10'],
      ['2026-11-02', '2026-11-08', '02/11'],
      ['2026-11-09', '2026-11-15', '09/11'],
      ['2026-11-16', '2026-11-22', '16/11'],
    ]);
  });
});

const journey = (id: string, transitDays: number, channelDays: number | null) => {
  const t = (iso: string, d = 0) => new Date(Date.parse(iso) + d * 86_400_000).toISOString();
  const atd = '2026-10-01T10:00:00-03:00';
  const ata = t(atd, transitDays);
  const registered = t(ata, 2);
  return ship({
    booking_ref: id,
    carrier_id: 'A',
    origin_locode: 'CNSHA',
    atd,
    ata,
    registered_at: registered,
    channel_at: channelDays === null ? null : t(registered, channelDays),
    released_at: t(registered, 4),
    delivered_at: t(registered, 6),
  });
};

describe('stageWeekGrid', () => {
  it('média de cada etapa pela semana em que ela termina (mesma regra do stage_breakdown)', () => {
    const rows = [journey('B1', 30, 1), journey('B2', 32, 2)];
    const weeks = weeksOf('2026-10-26', '2026-11-08');
    const grid = stageWeekGrid(rows, weeks);
    expect(grid).toHaveLength(8);
    const transit = grid[0]!;
    // arrivals: B1 31/10 (week of 26/10), B2 02/11 (week of 02/11)
    expect(transit).toEqual([30, 32]);
    for (const [j, w] of weeks.entries()) {
      const s = stageBreakdown(rows, { from: w.from, to: w.to }).detail!.stages;
      expect(grid.map((row) => row[j])).toEqual(s.map((x) => x.mean));
    }
  });
});

describe('slowestShipments e Gantt', () => {
  it('ordena pelo lead time e aponta a etapa que mais passou do p90', () => {
    const rows = [journey('B1', 30, 1), journey('B2', 32, 2), journey('B3', 31, 9), journey('B4', 31, 1)];
    const s = slowestShipments(rows, NOV, 3);
    expect(s.map((x) => x.booking_ref)).toEqual(['B2', 'B3', 'B4']);
    const b3 = s.find((x) => x.booking_ref === 'B3')!;
    expect(b3).toMatchObject({ stage: 'channel', stage_label: 'Parametrização', stage_days: 9 });
    expect(b3.over_p90).toBeGreaterThan(0);
    expect(b3.stages.find((x) => x.id === 'channel')).toMatchObject({ slaDays: expect.any(Number) });
  });

  it('etapa sem timestamp fica sem início no Gantt (não vira zero)', () => {
    const r = journey('B9', 30, null);
    const stats = stageBreakdown([r], NOV).detail!.stages;
    const g = shipmentStages(r, stats);
    expect(g.find((x) => x.id === 'channel')).toMatchObject({ end: null });
    expect(g.find((x) => x.id === 'release')).toMatchObject({ start: null });
    expect(g.find((x) => x.id === 'discharge')).toMatchObject({ start: null, end: null });
  });

  it('sem entregas no período → lista vazia', () => {
    expect(slowestShipments([journey('B1', 30, 1)], { from: '2026-01-01', to: '2026-01-31' })).toEqual([]);
  });
});
