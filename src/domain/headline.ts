/**
 * "Título-achado" of the dashboards (docs/DESIGN_SYSTEM.md): one sentence with the finding, in pt-BR, built from
 * KPI values already computed. Formatting only — no formula here.
 */
import { fmtDays, fmtPct, fmtUsd } from './format';
import type { RouteAgg } from './routes';
import type { Flow } from './types';

export { worstRoute } from './routes';

export type HeadlineKpis = { otif?: number | null; otd?: number | null; dd_cost?: number | null };
export type HeadlineFilters = { days: number; flow?: Flow | 'all' };
export type Headline = { title: string; period: string };

const has = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

const FLOW_LABEL: Record<Flow, string> = { import: 'importação', export: 'exportação' };

export function periodLabel(f: HeadlineFilters): string {
  const days = f.days === 1 ? 'no último dia' : `nos últimos ${f.days} dias`;
  return f.flow && f.flow !== 'all' ? `${days} · ${FLOW_LABEL[f.flow]}` : days;
}

/**
 * "OTIF de 77,1% e US$ 82 mil em demurrage". Falls back to OTD when OTIF is missing, and to a neutral
 * sentence when there is nothing to report.
 */
export function buildHeadline(kpis: HeadlineKpis, filters: HeadlineFilters): Headline {
  const parts: string[] = [];
  if (has(kpis.otif)) parts.push(`OTIF de ${fmtPct(kpis.otif)}`);
  else if (has(kpis.otd)) parts.push(`OTD de ${fmtPct(kpis.otd)}`);
  if (has(kpis.dd_cost)) parts.push(`${fmtUsd(kpis.dd_cost)} em demurrage`);
  const title = parts.length ? parts.join(' e ') : 'Sem dados de desempenho no período';
  return { title, period: periodLabel(filters) };
}

/** Lede with the worst route: "Pior rota: Xangai, com OTD de 62,0% e trânsito 4,1 dias acima do contratado". */
export function routeLede(route: RouteAgg | null, names: Readonly<Record<string, string>> = {}): string | null {
  if (!route || route.otd === null) return null;
  const name = names[route.port] ?? route.port;
  const base = `Pior rota: ${name}, com OTD de ${fmtPct(route.otd)}`;
  const dev = route.deviation_days;
  if (dev === null || Math.abs(dev) < 0.05) return base;
  return `${base} e trânsito ${fmtDays(Math.abs(dev))} ${dev > 0 ? 'acima' : 'abaixo'} do contratado`;
}
