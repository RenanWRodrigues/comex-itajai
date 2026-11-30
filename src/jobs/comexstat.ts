/**
 * Comex Stat ingestion (prompt 07; docs/DATA_SOURCES.md §1). Lives in jobs because connectors may not touch
 * the database (tests/architecture.test.ts); the connector stays pure (client, schema, map, code rules).
 *
 * For each scope × flow: window from (last stored month − 2, for revisions) — or January of the previous year on
 * the first run — to the last published month; split into chunks that never cross a year (the API returns
 * nothing otherwise): whole years for the small aggregate scopes, quarters for the detailed ones. Each chunk
 * replaces its months (a line removed in a revision disappears here too).
 *
 * Codes are discovered, never hard-coded, and cached in ref_codes: Itajaí's URF (the "ITAJAI" URF with trade),
 * SC's state code, the city codes of Itajaí and Navegantes, and each country's ISO alpha-3.
 */
import type { Db } from '@/db/client';
import { comexRepo } from '@/db/repos/comex';
import { refCodesRepo } from '@/db/repos/refCodes';
import { createComexStat, type ComexStatApi, type Query } from '@/connectors/comexstat/client';
import { cityCode, codeByName, nameLookup, normalizeName, pickItajaiUrf } from '@/connectors/comexstat/codes';
import { codeOf, mapGeneral, mergeByKey, parseNumber, type MapIssue } from '@/connectors/comexstat/map';
import type { GeneralResponse } from '@/connectors/comexstat/schema';
import { createLogger, type Logger } from '@/lib/log';
import type { ComexScope, Flow } from '@/domain/types';
import type { JobResult, QualityIssue } from './types';

export const SOURCE = 'comexstat';
const FLOWS: Flow[] = ['import', 'export'];
/** Re-read the last stored months: Comex Stat revises recent data. */
export const REVISION_MONTHS = 2;
/** Discovered codes older than this are looked up again. */
export const CODES_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Stored for countries without ISO code ("A Designar"…): looked up once, mapped to null. */
const NO_ISO = '-';

export type Codes = { urf: string; stateSC: string; itajai: string; navegantes: string };

type Spec = {
  scope: ComexScope;
  endpoint: 'general' | 'cities';
  details: string[];
  months: 12 | 3;
  filters?: (c: Codes) => Query['filters'];
  fixed?: (c: Codes) => { uf?: string; urf?: string; municipality?: string };
};

/** The slices kept (docs/DATA_SOURCES.md): Brazil only in aggregates, full detail only around Itajaí. */
export const SCOPES: Spec[] = [
  { scope: 'br_country', endpoint: 'general', details: ['country'], months: 12 },
  { scope: 'br_state', endpoint: 'general', details: ['state'], months: 12 },
  { scope: 'br_urf', endpoint: 'general', details: ['urf'], months: 12 },
  {
    scope: 'sc_country',
    endpoint: 'general',
    details: ['country'],
    months: 12,
    filters: (c) => [{ filter: 'state', values: [c.stateSC] }],
    fixed: () => ({ uf: 'SC' }),
  },
  {
    scope: 'urf_detail',
    endpoint: 'general',
    details: ['country', 'heading', 'via'],
    months: 3,
    filters: (c) => [{ filter: 'urf', values: [c.urf] }],
    fixed: (c) => ({ urf: c.urf }),
  },
  {
    scope: 'city_detail',
    endpoint: 'cities',
    details: ['city', 'country', 'heading'],
    months: 3,
    filters: (c) => [{ filter: 'city', values: [c.itajai, c.navegantes] }],
    fixed: () => ({ uf: 'SC' }),
  },
];

/* ---------- months ---------- */

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let ym = from; ym <= to; ym = addMonths(ym, 1)) out.push(ym);
  return out;
}

/** Consecutive chunks of at most `size` months that never cross a year. */
export function chunkMonths(from: string, to: string, size: number): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  for (const ym of monthsBetween(from, to)) {
    if (cur.length && (cur.length === size || cur[0]!.slice(0, 4) !== ym.slice(0, 4))) {
      out.push(cur);
      cur = [];
    }
    cur.push(ym);
  }
  if (cur.length) out.push(cur);
  return out;
}

/**
 * Window of one scope/flow: last stored − revisions (or Jan of the previous year) → published. `since` (the history
 * load of `pnpm bootstrap:prod`) moves the start earlier, never later.
 */
export function windowFor(last: string | null, published: string, since?: string): { from: string; to: string } | null {
  const first = `${Number(published.slice(0, 4)) - 1}-01`;
  const base = last ? addMonths(last, -REVISION_MONTHS) : first;
  const from = since && since < base ? since : base;
  return from <= published ? { from, to: published } : null;
}

/* ---------- ingestion ---------- */

export type IngestComexOpts = {
  /** Upper bound for the window (default: the API's last published month). */
  now?: string | Date;
  api?: ComexStatApi;
  log?: Logger;
  scopes?: readonly ComexScope[];
  /** Ingest even when the API's update date did not change since the last successful run. */
  force?: boolean;
  /** First month (YYYY-MM) of a history load; see windowFor. */
  since?: string;
};

export async function ingestComexStat(db: Db, opts: IngestComexOpts = {}): Promise<JobResult> {
  const api = opts.api ?? createComexStat(opts.log ? { log: opts.log } : {});
  const log = (opts.log ?? createLogger()).child({ component: 'comexstat' });
  const repo = comexRepo(db);
  const refs = refCodesRepo(db, SOURCE);
  const issues: QualityIssue[] = [];
  const onIssue = (i: MapIssue) => issues.push(i);

  const update = await api.lastUpdate();
  let published = update.ym;
  // Daily schedule, monthly data: nothing to do while the API's update date is the one already ingested.
  const seen = await refs.get('meta', 'updated');
  if (!opts.force && !opts.scopes && seen?.code === update.updated) {
    log.info('comexstat.unchanged', { updated: update.updated });
    return { rows: 0, issues: [] };
  }
  if (opts.now) {
    const cap = (typeof opts.now === 'string' ? opts.now : opts.now.toISOString()).slice(0, 7);
    if (cap < published) published = cap;
  }

  const codes = await resolveCodes(api, refs, published, log);
  const [ways, ufs, countries] = await Promise.all([api.ways(), api.ufs(), api.countries()]);
  const lookups = {
    via: nameLookup(ways.map((w) => [w.text, w.id])),
    uf: nameLookup(ufs.map((u) => [u.text, u.uf])),
    city: nameLookup([
      ['Itajaí - SC', codes.itajai],
      ['Navegantes - SC', codes.navegantes],
    ]),
  };
  const receitaByName = nameLookup(countries.map((c) => [c.text, c.id]));
  const iso = new Map((await refs.all('country')).map((r) => [r.key, r.code]));

  /** Makes sure every country of the response has its ISO code cached (one /tables/countries/{id} per new one). */
  const ensureIso = async (resp: GeneralResponse) => {
    const ids = new Set<string>();
    for (const r of resp.data.list) {
      const id = r.country ? receitaByName(r.country) : null;
      if (id && !iso.has(id)) ids.add(id);
    }
    for (const id of ids) {
      const d = await api.country(id);
      const code = d.coPaisIsoa3?.trim() || NO_ISO;
      iso.set(id, code);
      await refs.set([{ kind: 'country', key: id, code, label: d.country }]);
    }
  };
  /** ISO alpha-3; null for a known country without ISO ("A Designar"); undefined for an unknown name. */
  const countryIso = (name: string): string | null | undefined => {
    const id = receitaByName(name);
    if (!id) return undefined;
    const code = iso.get(id);
    return code && code !== NO_ISO ? code : null;
  };

  const wanted = new Set(opts.scopes ?? SCOPES.map((s) => s.scope));
  let rows = 0;
  for (const spec of SCOPES.filter((s) => wanted.has(s.scope))) {
    for (const flow of FLOWS) {
      const win = windowFor(await repo.lastYm(spec.scope, flow), published, opts.since);
      if (!win) continue;
      for (const months of chunkMonths(win.from, win.to, spec.months)) {
        const q: Query = {
          flow,
          monthDetail: true,
          period: { from: months[0]!, to: months.at(-1)! },
          filters: spec.filters?.(codes) ?? [],
          details: spec.details,
          metrics: ['metricFOB', 'metricKG', ...(flow === 'import' && spec.endpoint === 'general' ? ['metricFreight'] : [])],
        };
        const resp = spec.endpoint === 'cities' ? await api.queryCities(q) : await api.queryGeneral(q);
        await ensureIso(resp);
        const mapped = mergeByKey(mapGeneral(resp, {
          flow,
          scope: spec.scope,
          lookups: { ...lookups, country: countryIso },
          ...(spec.fixed ? { fixed: spec.fixed(codes) } : {}),
          onIssue,
        }));
        const n = await repo.replaceMonths(
          spec.scope,
          flow,
          months,
          mapped.map((m) => ({ ...m, scope: spec.scope })),
        );
        rows += n;
        log.info('comexstat.chunk', { scope: spec.scope, flow, from: months[0], to: months.at(-1), rows: n });
      }
    }
  }
  if (!opts.scopes) await refs.set([{ kind: 'meta', key: 'updated', code: update.updated, label: `Comex Stat atualizado em ${update.updated}` }]);
  return { rows, issues: dedupe(issues) };
}

function dedupe(issues: QualityIssue[]): QualityIssue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const k = `${i.rule}|${i.entity_key ?? ''}|${i.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ---------- code discovery ---------- */

type Refs = ReturnType<typeof refCodesRepo>;

async function cached(refs: Refs, kind: string, key: string, find: () => Promise<{ code: string; label?: string }>): Promise<string> {
  const hit = await refs.get(kind, key);
  if (hit && Date.now() - hit.updated_at.getTime() < CODES_TTL_MS) return hit.code;
  const found = await find();
  await refs.set([{ kind, key, code: found.code, label: found.label ?? null }]);
  return found.code;
}

export async function resolveCodes(api: ComexStatApi, refs: Refs, published: string, log: Logger): Promise<Codes> {
  const urf = await cached(refs, 'urf', 'itajai', async () => {
    const values = await api.filterValues('urf');
    const candidates = values.filter((v) => normalizeName(v.text).includes('ITAJAI')).map((v) => v.id);
    const year = published.slice(0, 4);
    const r = candidates.length > 1
      ? await api.queryGeneral({
          flow: 'import',
          monthDetail: false,
          period: { from: `${year}-01`, to: published },
          filters: [{ filter: 'urf', values: candidates }],
          details: ['urf'],
          metrics: ['metricFOB'],
        })
      : null;
    const fob = new Map((r?.data.list ?? []).map((x) => [codeOf(x.urf)!, parseNumber(x.metricFOB) ?? 0]));
    const picked = pickItajaiUrf(values, fob);
    log.info('comexstat.code', { kind: 'urf', key: 'itajai', code: picked.code, candidates: candidates.length });
    return picked;
  });
  const stateSC = await cached(refs, 'state', 'SC', async () => ({ code: codeByName(await api.filterValues('state'), 'Santa Catarina'), label: 'Santa Catarina' }));
  // The search is accent-sensitive ("itajai" finds nothing): search by the proper name.
  const itajai = await cached(refs, 'city', 'itajai', async () => cityCode(await api.cities('Itajaí'), 'Itajaí', 'SC'));
  const navegantes = await cached(refs, 'city', 'navegantes', async () => cityCode(await api.cities('Navegantes'), 'Navegantes', 'SC'));
  return { urf, stateSC, itajai, navegantes };
}
