/**
 * Code discovery rules (pure; the ingestion caches the results in ref_codes). Codes are never hard-coded:
 * they come from the API's own filter and auxiliary tables.
 */
import type { IdText } from './schema';

/** Accent- and case-insensitive key for matching names across endpoints. */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/**
 * The URF of the Port of Itajaí. Several URFs are named "ITAJAI" (2026-11: 0920600, 0925100, 0927800) and only one
 * has trade today, so among the candidates the one with the largest FOB in `fobByUrf` wins.
 */
export function pickItajaiUrf(values: readonly IdText[], fobByUrf: ReadonlyMap<string, number>): { code: string; label: string } {
  const candidates = values.filter((v) => normalizeName(v.text).includes('ITAJAI'));
  if (!candidates.length) throw new Error('Nenhuma URF de Itajaí em /general/filters/urf.');
  if (candidates.length === 1) return { code: candidates[0]!.id, label: candidates[0]!.text };
  const ranked = candidates.map((c) => ({ c, fob: fobByUrf.get(c.id) ?? 0 })).sort((a, b) => b.fob - a.fob);
  if (ranked[0]!.fob <= 0 || ranked[0]!.fob === ranked[1]!.fob) {
    throw new Error(`URF de Itajaí ambígua: ${candidates.map((c) => c.id).join(', ')} sem movimento que as diferencie.`);
  }
  return { code: ranked[0]!.c.id, label: ranked[0]!.c.text };
}

/** Code of a filter value by its exact (normalised) name, e.g. state "Santa Catarina" → "42". */
export function codeByName(values: readonly IdText[], name: string): string {
  const key = normalizeName(name);
  const hit = values.find((v) => normalizeName(v.text) === key);
  if (!hit) throw new Error(`Código de "${name}" não encontrado no Comex Stat.`);
  return hit.id;
}

/** City code from /tables/cities?search=… ("Itajaí - SC" → "4208203"). */
export function cityCode(rows: readonly IdText[], name: string, uf: string): { code: string; label: string } {
  const want = normalizeName(`${name} - ${uf}`);
  const hit = rows.find((r) => normalizeName(r.text) === want);
  if (!hit) throw new Error(`Município ${name} - ${uf} não encontrado no Comex Stat.`);
  return { code: hit.id, label: hit.text };
}

/** Name → code map with accent/case-insensitive lookup; unknown names return undefined. */
export function nameLookup(entries: Iterable<[name: string, code: string]>): (name: string) => string | undefined {
  const m = new Map<string, string>();
  for (const [name, code] of entries) m.set(normalizeName(name), code);
  return (name) => m.get(normalizeName(name));
}
