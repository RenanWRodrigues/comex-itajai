/**
 * Fixtures of the Comex Stat API (`pnpm fixtures:record --source=comexstat`). Public statistics: no
 * anonymisation. Queries are kept small (one SH4 or one month) so each file is a few KB, and codes are
 * discovered from the API like the ingestion does — none is hard-coded.
 */
import type { RecordPlan } from '@/lib/fixtures/recorder';
import { createComexStat, type Query } from './client';
import { cityCode, pickItajaiUrf } from './codes';
import { codeOf, parseNumber } from './map';

const api = createComexStat();
const MONTH = { from: '2026-10', to: '2026-10' };

let urfPromise: Promise<string> | null = null;
/** Itajaí's URF, chosen among the "ITAJAI" candidates by FOB (see codes.ts). */
const itajaiUrf = () =>
  (urfPromise ??= (async () => {
    const values = await api.filterValues('urf');
    const candidates = values.filter((v) => /ITAJA/i.test(v.text)).map((v) => v.id);
    const r = await api.queryGeneral({
      flow: 'import',
      monthDetail: false,
      period: { from: '2026-01', to: '2026-10' },
      filters: [{ filter: 'urf', values: candidates }],
      details: ['urf'],
      metrics: ['metricFOB'],
    });
    const fob = new Map(r.data.list.map((x) => [codeOf(x.urf)!, parseNumber(x.metricFOB) ?? 0]));
    return pickItajaiUrf(values, fob).code;
  })());

const query = (q: Partial<Query> & Pick<Query, 'flow' | 'details' | 'metrics'>): Query => ({
  monthDetail: true,
  period: MONTH,
  filters: [],
  ...q,
});

export const plan: RecordPlan = {
  source: 'comexstat',
  anonymize: false,
  cases: [
    { name: 'dates-updated', fetch: () => fetchRaw('/general/dates/updated') },
    { name: 'details', fetch: () => fetchRaw('/general/details?language=pt') },
    { name: 'metrics', fetch: () => fetchRaw('/general/metrics?language=pt') },
    { name: 'filters', fetch: () => fetchRaw('/general/filters?language=pt') },
    { name: 'filters-urf', fetch: () => fetchRaw('/general/filters/urf?language=pt') },
    { name: 'filters-state', fetch: () => fetchRaw('/general/filters/state?language=pt') },
    {
      name: 'general-import-itajai',
      fetch: async () =>
        postRaw(
          '/general',
          query({
            flow: 'import',
            period: { from: '2026-09', to: '2026-10' },
            filters: [
              { filter: 'urf', values: [await itajaiUrf()] },
              { filter: 'heading', values: ['8517'] },
            ],
            details: ['country', 'heading', 'via', 'state'],
            metrics: ['metricFOB', 'metricKG', 'metricFreight'],
          }),
        ),
    },
    {
      name: 'general-export-brasil-pais',
      fetch: () => postRaw('/general', query({ flow: 'export', details: ['country'], metrics: ['metricFOB', 'metricKG'] })),
    },
    {
      name: 'general-import-brasil-urf',
      fetch: () => postRaw('/general', query({ flow: 'import', details: ['urf'], metrics: ['metricFOB', 'metricKG', 'metricFreight'] })),
    },
    {
      name: 'cities-itajai-navegantes',
      fetch: async () => {
        const [itj, nvt] = await Promise.all([api.cities('Itajaí'), api.cities('Navegantes')]);
        return postRaw(
          '/cities',
          query({
            flow: 'export',
            filters: [
              { filter: 'city', values: [cityCode(itj, 'Itajaí', 'SC').code, cityCode(nvt, 'Navegantes', 'SC').code] },
              { filter: 'heading', values: ['0207'] },
            ],
            details: ['city', 'country', 'heading'],
            metrics: ['metricFOB', 'metricKG'],
          }),
        );
      },
    },
    { name: 'tables-countries', fetch: () => fetchRaw('/tables/countries?language=pt') },
    { name: 'country-160', fetch: () => fetchRaw('/tables/countries/160') },
    { name: 'tables-ways', fetch: () => fetchRaw('/tables/ways') },
    { name: 'tables-uf', fetch: () => fetchRaw('/tables/uf') },
    { name: 'tables-cities-itajai', fetch: () => fetchRaw(`/tables/cities?search=${encodeURIComponent('Itajaí')}`) },
  ],
};

/** Raw JSON exactly as the API sent it (our schemas transform/strip fields), with a pause between calls. */
async function raw(path: string, init: RequestInit = {}): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 8_000)); // ≤ 6 heavy calls a minute, as the ingestion
  const res = await fetch(`${process.env.COMEXSTAT_BASE_URL ?? 'https://api-comexstat.mdic.gov.br'}${path}`, {
    ...init,
    headers: { accept: 'application/json', 'user-agent': 'ylumora-comex/0.1', ...(init.body ? { 'content-type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${path}`);
  return res.json();
}
const fetchRaw = (path: string) => raw(path);
const postRaw = (path: string, body: Query) => raw(`${path}?language=pt`, { method: 'POST', body: JSON.stringify(body) });
