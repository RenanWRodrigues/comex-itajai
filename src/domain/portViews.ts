/**
 * Views of the /porto page over vessel calls (port_calls, ANTAQ), pure. Durations reuse the KPIs berth_wait and
 * berth_stay; a call belongs to a month by the end of each interval, as the KPIs (docs/KPIS.md).
 */
import { compute as berthStay } from './kpis/berth_stay';
import { compute as berthWait } from './kpis/berth_wait';
import { ratio } from './stats';
import { inPeriod } from './time';
import type { PortCallRow } from './types';

/** Ports of the comparison (SC and the South). UN/LOCODE; ports are real (CLAUDE.md rule 6), terminals are not shown. */
export const COMPLEX = ['BRITJ', 'BRNVT'] as const;
export const SOUTH_PORTS = [
  { locode: 'BRITJ', name: 'Itajaí' },
  { locode: 'BRNVT', name: 'Navegantes' },
  { locode: 'BRIOA', name: 'Itapoá' },
  { locode: 'BRSFS', name: 'São Francisco do Sul' },
  { locode: 'BRIBB', name: 'Imbituba' },
  { locode: 'BRPNG', name: 'Paranaguá' },
  { locode: 'BRRIG', name: 'Rio Grande' },
] as const;
export const portName = (locode: string) => SOUTH_PORTS.find((p) => p.locode === locode)?.name ?? locode;

type Call = PortCallRow & { port_locode: string };
type Period = { from: string; to: string };

const monthOf = (ts: string) => ts.slice(0, 7);

export type PortMonth = { port: string; ym: string; calls: number; wait_hours: number | null; stay_hours: number | null; tonnes: number };

/**
 * One cell per port × month of the period: calls berthed in the month, mean wait and time at berth (hours) and cargo
 * (t). A month without calls is a cell with zeros/nulls, so tables and the 3D bars keep every port and month.
 */
export function portMonths(rows: readonly Call[], ports: readonly string[], months: readonly string[]): PortMonth[] {
  const out: PortMonth[] = [];
  for (const port of ports) {
    const mine = rows.filter((r) => r.port_locode === port);
    for (const ym of months) {
      const p = { from: `${ym}-01`, to: lastDay(ym) };
      const berthed = mine.filter((r) => r.berthed_at && monthOf(r.berthed_at) === ym);
      const w = berthWait(mine, p);
      const s = berthStay(mine, p);
      out.push({
        port,
        ym,
        calls: berthed.length,
        wait_hours: w.value === null ? null : w.value * 24,
        stay_hours: s.value === null ? null : s.value * 24,
        tonnes: berthed.reduce((a, r) => a + (r.cargo_tonnes ?? 0), 0),
      });
    }
  }
  return out;
}

function lastDay(ym: string): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

export type PortSummary = {
  calls: number;
  wait_hours: number | null;
  wait_p90_hours: number | null;
  stay_hours: number | null;
  tonnes: number;
  /** Tonnes of Itajaí + Navegantes ÷ tonnes of all ports in the rows; null without cargo. */
  complex_share: number | null;
};

/** KPIs of the page over the calls of the given ports in the period. */
export function portSummary(rows: readonly Call[], p: Period): PortSummary {
  const berthed = rows.filter((r) => inPeriod(r.berthed_at, p.from, p.to));
  const w = berthWait(rows, p);
  const s = berthStay(rows, p);
  const tonnes = berthed.reduce((a, r) => a + (r.cargo_tonnes ?? 0), 0);
  const complex = berthed.filter((r) => (COMPLEX as readonly string[]).includes(r.port_locode)).reduce((a, r) => a + (r.cargo_tonnes ?? 0), 0);
  return {
    calls: berthed.length,
    wait_hours: w.value === null ? null : w.value * 24,
    wait_p90_hours: w.p90 == null ? null : w.p90 * 24,
    stay_hours: s.value === null ? null : s.value * 24,
    tonnes,
    complex_share: tonnes > 0 ? ratio(complex, tonnes) : null,
  };
}

export type PortRank = { port: string; name: string; calls: number; tonnes: number; wait_hours: number | null; share: number | null };

/** Ports of SC and the South by cargo in the period (largest first). */
export function portRanking(rows: readonly Call[], p: Period): PortRank[] {
  const total = rows.filter((r) => inPeriod(r.berthed_at, p.from, p.to)).reduce((a, r) => a + (r.cargo_tonnes ?? 0), 0);
  return SOUTH_PORTS.map(({ locode, name }) => {
    const s = portSummary(
      rows.filter((r) => r.port_locode === locode),
      p,
    );
    return { port: locode, name, calls: s.calls, tonnes: s.tonnes, wait_hours: s.wait_hours, share: total > 0 ? ratio(s.tonnes, total) : null };
  })
    .filter((r) => r.calls > 0)
    .sort((a, b) => b.tonnes - a.tonnes || a.name.localeCompare(b.name));
}
