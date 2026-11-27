/**
 * PTAX (Olinda) — the official BRL exchange rate. One rate per day: the closing bulletin ("Fechamento"), or the
 * latest quote of the day when the bulletin type is absent (CotacaoDolarPeriodo returns only the closing).
 */
import type { Currency, LocalDate } from '@/domain/types';
import type { PtaxQuote } from './schema';

export type DailyRate = { date: LocalDate; currency: Currency; buy: number; sell: number; source: 'bcb-ptax' };

/** "2026-11-24 13:09:28.0" → comparable number (the fraction has 0–6 digits, so compare by value, not text). */
function quoteTime(q: Pick<PtaxQuote, 'dataHoraCotacao'>): number {
  const [d, t = '00:00:00'] = q.dataHoraCotacao.split(' ');
  return Date.parse(`${d}T${t.length > 8 ? `${t.slice(0, 8)}.${t.slice(9).padEnd(3, '0').slice(0, 3)}` : t}Z`);
}

/** Closing quote among the quotes of ONE day: "Fechamento" when present, else the latest. */
export function pickClosing<Q extends { dataHoraCotacao: string; tipoBoletim?: string | undefined }>(quotes: readonly Q[]): Q {
  if (!quotes.length) throw new RangeError('Sem cotações para escolher o fechamento.');
  const closing = quotes.filter((q) => q.tipoBoletim === 'Fechamento');
  const pool = closing.length ? closing : quotes;
  return pool.reduce((best, q) => (quoteTime(q) > quoteTime(best) ? q : best));
}

/** One closing rate per day, in date order. */
export function dailyRates(quotes: readonly PtaxQuote[], currency: Currency): DailyRate[] {
  const byDay = new Map<string, PtaxQuote[]>();
  for (const q of quotes) {
    const day = q.dataHoraCotacao.slice(0, 10);
    const list = byDay.get(day);
    if (list) list.push(q);
    else byDay.set(day, [q]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, qs]) => {
      const c = pickClosing(qs);
      return { date, currency, buy: c.cotacaoCompra, sell: c.cotacaoVenda, source: 'bcb-ptax' as const };
    });
}

/** "2026-11-24" → "'11-24-2026'" (Olinda wants MM-DD-YYYY between single quotes). */
export function olindaDate(d: LocalDate): string {
  const [y, m, day] = d.split('-');
  return `'${m}-${day}-${y}'`;
}
