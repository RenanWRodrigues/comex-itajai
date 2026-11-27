/**
 * Test double of the Comex Stat API (MSW). Discovery endpoints serve the recorded fixtures; /general and /cities
 * build deterministic rows from the request body (months × requested details), so the ingestion can be tested
 * end to end without network. `requests` keeps every query body for assertions.
 */
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import filtersUrf from '../../../../tests/fixtures/comexstat/filters-urf.json';
import filtersState from '../../../../tests/fixtures/comexstat/filters-state.json';
import countries from '../../../../tests/fixtures/comexstat/tables-countries.json';
import ways from '../../../../tests/fixtures/comexstat/tables-ways.json';
import ufs from '../../../../tests/fixtures/comexstat/tables-uf.json';
import type { Query } from '../client';

export const BASE = 'https://api-comexstat.mdic.gov.br';

// Two pseudo-countries without ISO, as in the real API: both become country null and must be merged.
const ISO: Record<string, string> = { '160': 'CHN', '249': 'USA', '063': 'ARG', '994': '', '990': '' };
const COUNTRY_NAMES = ['China', 'Estados Unidos', 'Argentina', 'A Designar', 'Provisão de Navios e Aeronaves'];
const DIMENSIONS: Record<string, string[]> = {
  country: COUNTRY_NAMES,
  state: ['Santa Catarina', 'São Paulo'],
  urf: ['0927800 - ITAJAI', '0817600 - SANTOS'],
  heading: ['8517', '0207'],
  via: ['MARITIMA', 'AEREA'],
};
const CITIES: Record<string, string> = { '4208203': 'Itajaí - SC', '4211306': 'Navegantes - SC' };
const RESPONSE_KEY: Record<string, string> = { heading: 'headingCode', city: 'noMunMinsgUf' };

export type MockOpts = {
  /** Last published month. */
  published?: { year: string; month: string };
  /** FOB multiplier, to simulate a revision between two runs. */
  scale?: () => number;
};

function months(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number) as [number, number];
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    if (ym > to) return out;
    out.push(ym);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
}

/** Rows for a query: cartesian product of the requested details, restricted by the filters, one per month. */
export function rowsFor(q: Query, scale = 1): Record<string, string>[] {
  const filterOf = (f: string) => q.filters.find((x) => x.filter === f)?.values.map(String);
  const values = (d: string): string[] => {
    if (d === 'city') return (filterOf('city') ?? Object.keys(CITIES)).map((c) => CITIES[c] ?? c);
    if (d === 'urf') {
      // As in the real API (2026): of the URFs named ITAJAI only 0927800 has trade.
      const urfs = filterOf('urf');
      return urfs ? urfs.filter((u) => u === '0927800').map((u) => `${u} - ITAJAI`) : DIMENSIONS.urf!;
    }
    if (d === 'heading') return filterOf('heading') ?? DIMENSIONS.heading!;
    return DIMENSIONS[d] ?? [];
  };
  let combos: Record<string, string>[] = [{}];
  for (const d of q.details) combos = combos.flatMap((c) => values(d).map((v) => ({ ...c, [RESPONSE_KEY[d] ?? d]: v })));
  const out: Record<string, string>[] = [];
  for (const ym of months(q.period.from, q.period.to)) {
    combos.forEach((c, i) => {
      const fob = Math.round((1000 + Number(ym.slice(5)) * 10 + i) * scale);
      out.push({
        year: ym.slice(0, 4),
        ...(q.monthDetail ? { monthNumber: ym.slice(5) } : {}),
        ...c,
        metricFOB: String(fob),
        metricKG: String(fob * 2),
        ...(q.metrics.includes('metricFreight') ? { metricFreight: String(Math.round(fob / 10)) } : {}),
      });
    });
  }
  return out;
}

export function mockComexStat(opts: MockOpts = {}) {
  const requests: { path: string; body: Query }[] = [];
  const published = opts.published ?? { year: '2026', month: '10' };
  const handlers = [
    http.get(`${BASE}/general/dates/updated`, () =>
      HttpResponse.json({ data: { updated: '2026-11-06', year: published.year, monthNumber: published.month }, success: true, message: null }),
    ),
    http.get(`${BASE}/general/filters/urf`, () => HttpResponse.json(filtersUrf)),
    http.get(`${BASE}/general/filters/state`, () => HttpResponse.json(filtersState)),
    http.get(`${BASE}/tables/countries`, () => HttpResponse.json(countries)),
    http.get(`${BASE}/tables/countries/:id`, ({ params }) => {
      const id = String(params.id);
      const name = countries.data.list.find((c) => c.id === id)?.text ?? id;
      return HttpResponse.json({ data: { id, country: name, coPaisIsoa3: ISO[id] ?? `X${id}` }, success: true });
    }),
    http.get(`${BASE}/tables/ways`, () => HttpResponse.json(ways)),
    http.get(`${BASE}/tables/uf`, () => HttpResponse.json(ufs)),
    http.get(`${BASE}/tables/cities`, ({ request }) => {
      const search = new URL(request.url).searchParams.get('search') ?? '';
      const data = Object.entries(CITIES)
        .filter(([, text]) => text.toLowerCase().startsWith(search.toLowerCase()))
        .map(([id, text]) => ({ id, text, noMunMin: text.split(' - ')[0] }));
      return HttpResponse.json({ data, success: true });
    }),
    ...(['general', 'cities'] as const).map((p) =>
      http.post(`${BASE}/${p}`, async ({ request }) => {
        const body = (await request.json()) as Query;
        requests.push({ path: `/${p}`, body });
        return HttpResponse.json({ data: { list: rowsFor(body, opts.scale?.() ?? 1) }, success: true, message: null });
      }),
    ),
  ];
  const server = setupServer(...handlers);
  return Object.assign(server, { requests });
}
