/**
 * "Título-achado" of the dashboards (docs/DESIGN_SYSTEM.md): one sentence with the finding, in pt-BR, built from
 * KPI values already computed. Formatting only — no formula here.
 */
import { fmtDays, fmtDec, fmtPct, fmtUsd } from './format';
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

/* ---------- /brasil ---------- */

export type TradeHeadlineInput = {
  recorte: 'brasil' | 'sc' | 'urf-itajai' | 'municipios';
  flow: Flow;
  fob: number | null;
  /** share_itajai (URF of Itajaí ÷ Brazil, same flow and period). */
  shareItajai: number | null;
  leader: string | null;
  /** "jan–out/2026". */
  periodText: string;
};

const SUBJECT: Record<TradeHeadlineInput['recorte'], { name: string; plural: boolean }> = {
  brasil: { name: 'O Brasil', plural: false },
  sc: { name: 'Santa Catarina', plural: false },
  'urf-itajai': { name: 'O porto de Itajaí (URF)', plural: false },
  municipios: { name: 'Itajaí e Navegantes', plural: true },
};

/**
 * Finding of /brasil: "Itajaí responde por 3,2% das importações do Brasil; China lidera" (URF of Itajaí) or
 * "O Brasil importou US$ 210 bi em jan–out/2026; China lidera". `highlight` is the number painted in the title.
 */
export function tradeHeadline(i: TradeHeadlineInput): { title: string; highlight: string | null } {
  const lead = i.leader ? `; ${i.leader} lidera` : '';
  const noun = i.flow === 'import' ? 'importações' : 'exportações';
  if (i.fob === null) return { title: `Sem dados do Comex Stat para ${SUBJECT[i.recorte].name.replace(/^O /, 'o ')} em ${i.periodText}`, highlight: null };
  if (i.recorte === 'urf-itajai' && has(i.shareItajai)) {
    const pct = fmtPct(i.shareItajai);
    return { title: `Itajaí responde por ${pct} das ${noun} do Brasil${lead}`, highlight: pct };
  }
  const s = SUBJECT[i.recorte];
  const verb = i.flow === 'import' ? (s.plural ? 'importaram' : 'importou') : s.plural ? 'exportaram' : 'exportou';
  const money = fmtUsd(i.fob);
  return { title: `${s.name} ${verb} ${money} em ${i.periodText}${lead}`, highlight: money };
}

/** "jan–out/2026" (or "out/2026" for a single month). */
export function ytdText(year: number, month: number): string {
  const m = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return month === 1 ? `jan/${year}` : `jan–${m[month - 1]}/${year}`;
}

/* ---------- /porto ---------- */

/**
 * Finding of /porto from Itajaí's monthly mean wait (hours), oldest first: "Espera média para atracar em Itajaí subiu
 * para 18 h em outubro" (or "caiu", or "ficou em"). Null when there are not two months with data.
 */
export function portHeadline(months: readonly { ym: string; wait_hours: number | null }[]): { title: string; highlight: string } | null {
  const withData = months.filter((m) => m.wait_hours !== null);
  if (withData.length < 2) return null;
  const [prev, last] = withData.slice(-2) as [{ ym: string; wait_hours: number }, { ym: string; wait_hours: number }];
  const names = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const month = names[Number(last.ym.slice(5, 7)) - 1]!;
  const hours = `${fmtDec(last.wait_hours, 0)} h`;
  const diff = last.wait_hours - prev.wait_hours;
  const verb = Math.abs(diff) < 0.5 ? 'ficou em' : diff > 0 ? 'subiu para' : 'caiu para';
  return { title: `Espera média para atracar em Itajaí ${verb} ${hours} em ${month}`, highlight: hours };
}
