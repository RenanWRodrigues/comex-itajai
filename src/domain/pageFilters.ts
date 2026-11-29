/**
 * Filters of /brasil and /porto as they live in the URL (defaults omitted). Pure: shared by the Server Components,
 * the client views and the APIs. Anything invalid falls back to the default — a page never fails on a URL.
 */
import { towerFiltersFrom, towerQuery, type TowerFilters } from './towerFilters';
import type { ComexScope, Flow } from './types';

type Params = Record<string, string | string[] | undefined>;
const one = (p: Params, k: string) => {
  const v = p[k];
  return Array.isArray(v) ? v[0] : v;
};

/* ---------- /brasil ---------- */

export const RECORTES = [
  { value: 'brasil', label: 'Brasil', scope: 'br_country', place: 'do Brasil' },
  { value: 'sc', label: 'Santa Catarina', scope: 'sc_country', place: 'de Santa Catarina' },
  { value: 'urf-itajai', label: 'URF Itajaí (porto)', scope: 'urf_detail', place: 'da URF de Itajaí' },
  { value: 'municipios', label: 'Municípios Itajaí e Navegantes', scope: 'city_detail', place: 'de Itajaí e Navegantes' },
] as const satisfies readonly { value: string; label: string; scope: ComexScope; /** "Parceiros comerciais <place>": already contracted (do/da/de). */ place: string }[];
export type Recorte = (typeof RECORTES)[number]['value'];

export type BrasilFilters = { flow: Flow; recorte: Recorte; year: number | null; month: number | null; sh2: string | null };
export const DEFAULT_BRASIL: BrasilFilters = { flow: 'import', recorte: 'brasil', year: null, month: null, sh2: null };

export function brasilFiltersFrom(p: Params): BrasilFilters {
  const flow = one(p, 'flow');
  const recorte = one(p, 'recorte');
  const year = Number(one(p, 'ano'));
  const month = Number(one(p, 'mes'));
  const sh2 = one(p, 'sh2');
  return {
    flow: flow === 'export' ? 'export' : 'import',
    recorte: RECORTES.some((r) => r.value === recorte) ? (recorte as Recorte) : 'brasil',
    year: Number.isInteger(year) && year >= 1997 && year <= 2100 ? year : null,
    month: Number.isInteger(month) && month >= 1 && month <= 12 ? month : null,
    sh2: sh2 && /^\d{2}$/.test(sh2) ? sh2 : null,
  };
}

export function brasilQuery(f: BrasilFilters): string {
  const q = new URLSearchParams();
  if (f.flow !== 'import') q.set('flow', f.flow);
  if (f.recorte !== 'brasil') q.set('recorte', f.recorte);
  if (f.year !== null) q.set('ano', String(f.year));
  if (f.month !== null) q.set('mes', String(f.month));
  if (f.sh2) q.set('sh2', f.sh2);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/* ---------- /porto ---------- */

export const PORT_PERIODS = [6, 12, 24] as const;
export type PortPeriod = (typeof PORT_PERIODS)[number];
/** Comparison ports offered next to Itajaí (UN/LOCODE). */
export const COMPARE_PORTS = ['BRNVT', 'BRIOA', 'BRSFS', 'BRIBB', 'BRPNG', 'BRRIG'] as const;
export type PortoFilters = { months: PortPeriod; compare: string[] };
export const DEFAULT_PORTO: PortoFilters = { months: 12, compare: ['BRNVT'] };

export function portoFiltersFrom(p: Params): PortoFilters {
  const months = Number(one(p, 'meses'));
  const raw = one(p, 'portos');
  const compare = raw === undefined ? DEFAULT_PORTO.compare : [...new Set(raw.split(',').filter((x) => (COMPARE_PORTS as readonly string[]).includes(x)))];
  return { months: (PORT_PERIODS as readonly number[]).includes(months) ? (months as PortPeriod) : 12, compare };
}

export function portoQuery(f: PortoFilters): string {
  const q = new URLSearchParams();
  if (f.months !== 12) q.set('meses', String(f.months));
  const sameAsDefault = f.compare.length === DEFAULT_PORTO.compare.length && f.compare.every((c, i) => c === DEFAULT_PORTO.compare[i]);
  if (!sameAsDefault) q.set('portos', f.compare.join(','));
  const s = q.toString();
  return s ? `?${s}` : '';
}

/* ---------- /rotas and /prazos (tower filters + a page-specific selection) ---------- */

export type RotasFilters = TowerFilters & { port: string | null };
export type PrazosFilters = TowerFilters & { booking: string | null };

const LOCODE = /^[A-Z]{2}[A-Z2-9]{3}$/;
const BOOKING = /^[\w./-]{1,40}$/;

export function rotasFiltersFrom(p: Params, carrierIds: readonly string[] = []): RotasFilters {
  const port = one(p, 'port');
  return { ...towerFiltersFrom(p, carrierIds), port: port && LOCODE.test(port) ? port : null };
}
export function rotasQuery(f: RotasFilters): string {
  const q = new URLSearchParams(towerQuery(f).replace(/^\?/, ''));
  if (f.port) q.set('port', f.port);
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function prazosFiltersFrom(p: Params, carrierIds: readonly string[] = []): PrazosFilters {
  const booking = one(p, 'embarque');
  return { ...towerFiltersFrom(p, carrierIds), booking: booking && BOOKING.test(booking) ? booking : null };
}
export function prazosQuery(f: PrazosFilters): string {
  const q = new URLSearchParams(towerQuery(f).replace(/^\?/, ''));
  if (f.booking) q.set('embarque', f.booking);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/* ---------- /demurrage (containers are import-only: no flow filter) ---------- */

export type DemurrageFilters = { period: TowerFilters['period']; carrier: string | null };
export const DEFAULT_DEMURRAGE: DemurrageFilters = { period: 90, carrier: null };

export function demurrageFiltersFrom(p: Params, carrierIds: readonly string[] = []): DemurrageFilters {
  const t = towerFiltersFrom(p, carrierIds);
  return { period: t.period, carrier: t.carrier };
}
export function demurrageQuery(f: DemurrageFilters): string {
  return towerQuery({ flow: 'all', period: f.period, carrier: f.carrier });
}
