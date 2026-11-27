/**
 * Raw Comex Stat rows → domain rows (pure). Numbers come as strings ("123456", sometimes "1.234,5"); month as
 * year + monthNumber; country, via, UF and city come by NAME and are turned into codes by the lookups.
 * A row without FOB/kg or month is dropped and reported (data_quality_issues).
 */
import type { ComexScope, Flow } from '@/domain/types';
import type { GeneralResponse, GeneralRow } from './schema';

export type MappedComex = {
  scope?: ComexScope;
  ym: string;
  flow: Flow;
  country_iso3: string | null;
  sh4: string | null;
  uf: string | null;
  urf: string | null;
  via: string | null;
  municipality: string | null;
  fob_usd: number;
  kg: number;
  freight_usd: number | null;
};

export type MapIssue = { entity: 'comex_monthly'; entity_key?: string; rule: string; message: string };

/**
 * Name → code lookups (built from the auxiliary tables). A lookup returns the code, `null` for a known name that
 * has no code (e.g. country "A Designar" has no ISO) or `undefined` for an unknown name (reported as an issue).
 * Missing lookup = keep null without complaining.
 */
export type Lookup = (name: string) => string | null | undefined;
export type Lookups = { country?: Lookup; via?: Lookup; uf?: Lookup; city?: Lookup };

export type MapOpts = {
  flow: Flow;
  scope?: ComexScope;
  lookups?: Lookups;
  /** Fixed columns of the query (e.g. uf 'SC' when filtered by Santa Catarina). */
  fixed?: Partial<Pick<MappedComex, 'uf' | 'urf' | 'municipality'>>;
  onIssue?: (i: MapIssue) => void;
};

/** "123456" → 123456; "1.234,56" → 1234.56; "" / null / junk → null. */
export function parseNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (s === '') return null;
  const normal = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  if (!/^-?\d+(\.\d+)?$/.test(normal)) return null;
  return Number(normal);
}

/** "0927800 - ITAJAI" → "0927800". */
export function codeOf(labelled: string | null | undefined): string | null {
  if (!labelled) return null;
  const m = /^\s*([0-9A-Z]+)\s+-\s+/.exec(labelled);
  return m ? m[1]! : labelled.trim();
}

function ymOf(r: GeneralRow): string | null {
  const y = String(r.year ?? '').trim();
  const m = String(r.monthNumber ?? '').trim();
  if (!/^\d{4}$/.test(y) || !/^\d{1,2}$/.test(m) || Number(m) < 1 || Number(m) > 12) return null;
  return `${y}-${m.padStart(2, '0')}`;
}

/**
 * Sums rows that fall on the same natural key. Different source lines can collapse into one key: several countries
 * without ISO code ("A Designar", "Provisão de Navios e Aeronaves"…) all become country null, and two Receita
 * codes can share one ISO. Writing them separately would hit the unique key twice in one statement.
 */
export function mergeByKey(rows: readonly MappedComex[]): MappedComex[] {
  const byKey = new Map<string, MappedComex>();
  for (const r of rows) {
    const key = [r.scope, r.ym, r.flow, r.country_iso3, r.sh4, r.uf, r.urf, r.via, r.municipality].join('|');
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...r });
      continue;
    }
    prev.fob_usd += r.fob_usd;
    prev.kg += r.kg;
    prev.freight_usd = prev.freight_usd === null && r.freight_usd === null ? null : (prev.freight_usd ?? 0) + (r.freight_usd ?? 0);
  }
  return [...byKey.values()];
}

export function mapGeneral(resp: GeneralResponse, opts: MapOpts): MappedComex[] {
  const out: MappedComex[] = [];
  const issue = (rule: string, message: string, key?: string) =>
    opts.onIssue?.({ entity: 'comex_monthly', rule, message, ...(key ? { entity_key: key } : {}) });
  const unknown = new Set<string>();
  const look = (kind: keyof Lookups, name: string | null | undefined): string | null => {
    if (!name) return null;
    const fn = opts.lookups?.[kind];
    if (!fn) return null;
    const code = fn(name);
    if (code === undefined && !unknown.has(`${kind}:${name}`)) {
      unknown.add(`${kind}:${name}`);
      issue(`${kind}_sem_codigo`, `Comex Stat: ${kind === 'country' ? 'país' : kind} "${name}" sem código conhecido.`, name);
    }
    return code ?? null;
  };

  for (const r of resp.data.list) {
    const ym = ymOf(r);
    const fob = parseNumber(r.metricFOB);
    const kg = parseNumber(r.metricKG);
    if (!ym || fob === null || kg === null) {
      issue('linha_incompleta', `Comex Stat: linha sem ${!ym ? 'mês' : fob === null ? 'FOB' : 'kg'} descartada (${r.year ?? '?'}-${r.monthNumber ?? '?'}).`);
      continue;
    }
    out.push({
      ...(opts.scope ? { scope: opts.scope } : {}),
      ym,
      flow: opts.flow,
      country_iso3: look('country', r.country),
      sh4: r.headingCode?.trim() || null,
      uf: opts.fixed?.uf ?? look('uf', r.state),
      urf: opts.fixed?.urf ?? codeOf(r.urf),
      via: look('via', r.via),
      municipality: opts.fixed?.municipality ?? look('city', r.noMunMinsgUf),
      fob_usd: fob,
      kg,
      freight_usd: parseNumber(r.metricFreight),
    });
  }
  return out;
}
