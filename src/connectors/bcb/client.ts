/**
 * Banco Central APIs (docs/DATA_SOURCES.md §3), open and free: Olinda PTAX and SGS. Retries 429/5xx, timeouts
 * and network errors; at most 30 requests a minute per host.
 */
import { createClient, type ClientOpts } from '@/lib/http/client';
import type { Currency, LocalDate } from '@/domain/types';
import { dailyRates, olindaDate, type DailyRate } from './ptax';
import { PtaxResponse, SgsResponse } from './schema';
import { assertUltimos, sgsDate, splitWindows, toPoints, type SeriesPoint } from './sgs';

export const OLINDA_BASE_URL = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata';
export const SGS_BASE_URL = 'https://api.bcb.gov.br/dados/serie';

/** SGS series 1: US dollar, selling rate (daily) — the same figure as the PTAX selling rate. */
export const SGS_USD_SELL = 1;

export type BcbOpts = Partial<Pick<ClientOpts, 'fetch' | 'sleep' | 'random' | 'now' | 'log'>> & {
  olindaBaseUrl?: string;
  sgsBaseUrl?: string;
  requestsPerMinute?: number;
};

export function createBcb(opts: BcbOpts = {}) {
  const shared = {
    timeoutMs: 60_000,
    retry: { max: 4, minDelayMs: 5_000, on: [429, 500, 502, 503, 504, 'timeout', 'network'] as const },
    rateLimit: { requestsPerMinute: opts.requestsPerMinute ?? 30 },
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    ...(opts.sleep ? { sleep: opts.sleep } : {}),
    ...(opts.random ? { random: opts.random } : {}),
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  };
  const olinda = createClient({
    ...shared,
    retry: { ...shared.retry, on: [...shared.retry.on] },
    baseUrl: opts.olindaBaseUrl ?? process.env.BCB_OLINDA_BASE_URL ?? OLINDA_BASE_URL,
  });
  const sgs = createClient({
    ...shared,
    retry: { ...shared.retry, on: [...shared.retry.on] },
    baseUrl: opts.sgsBaseUrl ?? process.env.BCB_SGS_BASE_URL ?? SGS_BASE_URL,
  });

  return {
    /** Daily closing PTAX of `currency` in [from, to] (business days only). */
    async ptax(currency: Exclude<Currency, 'BRL'>, from: LocalDate, to: LocalDate): Promise<DailyRate[]> {
      const range = { '@dataInicial': olindaDate(from), '@dataFinalCotacao': olindaDate(to), $format: 'json' };
      const r =
        currency === 'USD'
          ? await olinda.get('CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)', {
              query: range,
              schema: PtaxResponse,
            })
          : await olinda.get('CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)', {
              query: { '@moeda': `'${currency}'`, ...range },
              schema: PtaxResponse,
            });
      return dailyRates(r.value, currency);
    },

    /** A daily SGS series in [from, to], split in windows of at most 10 years. */
    async fetchSeries(code: number, from: LocalDate, to: LocalDate): Promise<SeriesPoint[]> {
      const out: SeriesPoint[] = [];
      for (const [a, b] of splitWindows(from, to)) {
        const raw = await sgs.get(`bcdata.sgs.${code}/dados`, {
          query: { formato: 'json', dataInicial: sgsDate(a), dataFinal: sgsDate(b) },
          schema: SgsResponse,
        });
        out.push(...toPoints(raw));
      }
      return out;
    },

    /** Last N (≤ 20) values of a series — only for quick checks, never for ranges. */
    async lastValues(code: number, n: number): Promise<SeriesPoint[]> {
      assertUltimos(n);
      return toPoints(await sgs.get(`bcdata.sgs.${code}/dados/ultimos/${n}`, { query: { formato: 'json' }, schema: SgsResponse }));
    },
  };
}

export type BcbApi = ReturnType<typeof createBcb>;
