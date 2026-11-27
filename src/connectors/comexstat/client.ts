/**
 * Comex Stat API (MDIC/Secex) — open and free, no authentication (docs/DATA_SOURCES.md §1).
 * Two clients on the same host: heavy queries (/general, /cities) at 6 req/min with a 120 s timeout, and the
 * light discovery/tables calls at 30 req/min. Both retry 429/5xx (honouring Retry-After, ≥ 10 s otherwise),
 * timeouts and network errors. No business rules here (skill conector-api).
 */
import { createClient, type ClientOpts } from '@/lib/http/client';
import type { Logger } from '@/lib/log';
import {
  CitiesTable,
  CountriesTable,
  CountryDetail,
  DatesUpdatedResponse,
  FilterValuesResponse,
  GeneralResponse,
  ListResponse,
  MetricsResponse,
  UfTable,
  WaysTable,
} from './schema';

export const COMEXSTAT_BASE_URL = 'https://api-comexstat.mdic.gov.br';

export type Filter = { filter: string; values: (string | number)[] };
export type Query = {
  flow: 'import' | 'export';
  monthDetail: boolean;
  /** "AAAA-MM"; the API returns nothing when the period crosses a year (observed 2026-11). */
  period: { from: string; to: string };
  filters: Filter[];
  details: string[];
  metrics: string[];
};

export function assertQuery(q: Query): void {
  const re = /^\d{4}-(0[1-9]|1[0-2])$/;
  if (!re.test(q.period.from) || !re.test(q.period.to)) throw new RangeError(`Período inválido: ${q.period.from}..${q.period.to}`);
  if (q.period.from.slice(0, 4) !== q.period.to.slice(0, 4)) {
    throw new RangeError('O Comex Stat devolve vazio para período entre anos: quebre a consulta por ano.');
  }
  if (q.period.from > q.period.to) throw new RangeError('Período invertido.');
}

const RETRY = { max: 5, minDelayMs: 10_000, on: [429, 502, 503, 504, 'timeout', 'network'] as const };

export type ComexStatOpts = Partial<Pick<ClientOpts, 'fetch' | 'sleep' | 'random' | 'now' | 'log'>> & {
  baseUrl?: string;
  queriesPerMinute?: number;
  lookupsPerMinute?: number;
  log?: Logger;
};

export function createComexStat(opts: ComexStatOpts = {}) {
  const baseUrl = opts.baseUrl ?? process.env.COMEXSTAT_BASE_URL ?? COMEXSTAT_BASE_URL;
  const shared = {
    baseUrl,
    retry: { ...RETRY, on: [...RETRY.on] },
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    ...(opts.sleep ? { sleep: opts.sleep } : {}),
    ...(opts.random ? { random: opts.random } : {}),
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  };
  const heavy = createClient({ ...shared, timeoutMs: 120_000, rateLimit: { requestsPerMinute: opts.queriesPerMinute ?? 6 } });
  const light = createClient({ ...shared, timeoutMs: 30_000, rateLimit: { requestsPerMinute: opts.lookupsPerMinute ?? 30 } });
  const pt = { language: 'pt' };

  return {
    async queryGeneral(body: Query) {
      assertQuery(body);
      return heavy.post('/general', { json: body, query: pt, schema: GeneralResponse });
    },
    async queryCities(body: Query) {
      assertQuery(body);
      return heavy.post('/cities', { json: body, query: pt, schema: GeneralResponse });
    },
    /** Last month published ("AAAA-MM") and the date it was updated. */
    async lastUpdate(): Promise<{ ym: string; updated: string }> {
      const r = await light.get('/general/dates/updated', { schema: DatesUpdatedResponse });
      return { ym: `${r.data.year}-${String(r.data.monthNumber).padStart(2, '0')}`, updated: r.data.updated };
    },
    /** Values of a filter of /general (e.g. 'urf', 'state'), flattened. */
    filterValues: (name: string) => light.get(`/general/filters/${encodeURIComponent(name)}`, { query: pt, schema: FilterValuesResponse }),
    details: () => light.get('/general/details', { query: pt, schema: ListResponse }),
    metrics: () => light.get('/general/metrics', { query: pt, schema: MetricsResponse }),
    countries: async () => (await light.get('/tables/countries', { query: pt, schema: CountriesTable })).data.list,
    country: async (id: string) => (await light.get(`/tables/countries/${encodeURIComponent(id)}`, { schema: CountryDetail })).data,
    ways: async () => (await light.get('/tables/ways', { schema: WaysTable })).data,
    ufs: async () => (await light.get('/tables/uf', { schema: UfTable })).data,
    cities: async (search: string) => (await light.get('/tables/cities', { query: { search }, schema: CitiesTable })).data,
  };
}

export type ComexStatApi = ReturnType<typeof createComexStat>;

let defaultApi: ComexStatApi | null = null;
const api = () => (defaultApi ??= createComexStat());

/** Shortcuts on a process-wide client (used by tests/live and scripts). */
export const queryGeneral = (body: Query) => api().queryGeneral(body);
export const queryCities = (body: Query) => api().queryCities(body);
export const lastUpdate = async () => (await api().lastUpdate()).ym;
export const filterValues = (name: string) => api().filterValues(name);
