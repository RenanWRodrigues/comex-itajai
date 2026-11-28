/**
 * Everything /porto shows (numbers; the UI formats): vessel calls of Itajaí and the chosen comparison ports over the
 * last N months, from port_calls (ANTAQ). Until the ANTAQ connector exists (prompt 08, download offline) the table
 * is empty and the page explains it — no simulated port data (decision of 28/11/2026).
 */
import { portHeadline } from '@/domain/headline';
import type { PortoFilters } from '@/domain/pageFilters';
import { portMonths, portRanking, portSummary, SOUTH_PORTS, type PortMonth, type PortRank, type PortSummary } from '@/domain/portViews';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { firstOfMonthBack } from '@/domain/towerFilters';
import { periodMonths } from '@/domain/tradeViews';
import type { Db } from '../client';
import { portCallsRepo } from '../repos/portCalls';

export type PortoData = {
  filters: PortoFilters;
  period: { from: string; to: string };
  /** Itajaí first, then the comparison ports. */
  ports: { locode: string; name: string }[];
  months: string[];
  /** Itajaí + Navegantes and every selected port, all months (zeros when no call). */
  cells: PortMonth[];
  summary: PortSummary;
  ranking: PortRank[];
  headline: { title: string; highlight: string } | null;
  /** Calls stored for any port (0 = ANTAQ not ingested yet). */
  total_calls: number;
};

export async function portoData(db: Db, f: PortoFilters, now: Date): Promise<PortoData> {
  const to = todayLocal(now);
  const from = firstOfMonthBack(to, f.months - 1);
  const period = { from, to };
  const months = periodMonths(period);
  const locodes = ['BRITJ', ...f.compare.filter((c) => c !== 'BRITJ')];
  const all = await portCallsRepo(db).list({ from: addDaysLocal(from, -40), to });
  const calls = all.filter((c) => c.port_locode);
  const mine = calls.filter((c) => locodes.includes(c.port_locode));
  const cells = portMonths(mine, locodes, months);
  return {
    filters: f,
    period,
    ports: locodes.map((l) => ({ locode: l, name: SOUTH_PORTS.find((p) => p.locode === l)?.name ?? l })),
    months,
    cells,
    // KPIs of the complex (Itajaí + Navegantes); its share is over every port with calls in the period.
    summary: {
      ...portSummary(
        calls.filter((c) => c.port_locode === 'BRITJ' || c.port_locode === 'BRNVT'),
        period,
      ),
      complex_share: portSummary(calls, period).complex_share,
    },
    ranking: portRanking(calls, period),
    headline: portHeadline(cells.filter((c) => c.port === 'BRITJ')),
    total_calls: all.length,
  };
}
