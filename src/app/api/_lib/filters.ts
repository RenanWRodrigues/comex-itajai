/**
 * Common filters of the dashboard API, validated from `searchParams` with Zod (CLAUDE.md: everything that comes in is
 * validated). The period is relative to TODAY in São Paulo: `period=90` = the last 90 local days including today;
 * `period=custom` needs `from` and `to`. Messages in pt-BR; an invalid filter becomes HTTP 400.
 */
import { z } from 'zod';
import type { Filters } from '@/db/filters';
import { addDaysLocal, todayLocal } from '@/domain/time';
import type { ComexScope, LocalDate } from '@/domain/types';
import { ApiError } from './http';

export const PERIODS = ['30', '90', '180', 'custom'] as const;
export type Period = (typeof PERIODS)[number];

/** Longest custom period (comparisons with the previous year read twice this). */
export const MAX_PERIOD_DAYS = 3 * 366;

const isRealDate = (s: string) => {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const localDateSchema = (label: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: `${label} deve estar no formato AAAA-MM-DD.` })
    .refine(isRealDate, { error: `${label} não é uma data válida.` });
const code = (label: string, re: RegExp, example: string) => z.string().regex(re, { error: `${label} inválido (exemplo: ${example}).` });

/** UN/LOCODE: 2-letter country + 3 letters/digits. */
const LOCODE = /^[A-Z]{2}[A-Z2-9]{3}$/;
/** Carrier / terminal ids of the reference tables. */
const ID = /^[A-Za-z0-9_-]{1,40}$/;

export const filtersSchema = z
  .object({
    flow: z.enum(['import', 'export'], { error: 'Fluxo deve ser "import" ou "export".' }).optional(),
    period: z.enum(PERIODS, { error: 'Período deve ser 30, 90, 180 ou custom.' }).default('90'),
    from: localDateSchema('Início do período (from)').optional(),
    to: localDateSchema('Fim do período (to)').optional(),
    carrier: code('Armador', ID, 'MSK').optional(),
    terminal: code('Terminal', ID, 'T1').optional(),
    port: code('Porto', LOCODE, 'BRITJ').optional(),
    route: code('Rota (porto estrangeiro)', LOCODE, 'CNSHA').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.period !== 'custom') {
      if (v.from || v.to) ctx.addIssue({ code: 'custom', message: 'Use from/to só com período custom.' });
      return;
    }
    if (!v.from || !v.to) {
      ctx.addIssue({ code: 'custom', message: 'Período custom exige from e to (AAAA-MM-DD).' });
      return;
    }
    if (v.from > v.to) ctx.addIssue({ code: 'custom', message: 'Início do período (from) depois do fim (to).' });
    else if (Date.parse(v.to) - Date.parse(v.from) > (MAX_PERIOD_DAYS - 1) * 86_400_000) {
      ctx.addIssue({ code: 'custom', message: `Período custom de no máximo ${MAX_PERIOD_DAYS} dias.` });
    }
  });

export type ApiFilters = {
  period: Period;
  /** Repository filters with the period resolved to local dates. */
  filters: Filters & { from: LocalDate; to: LocalDate };
};

/** First Zod issue as a pt-BR message. */
export function zodMessage(e: z.ZodError): string {
  return e.issues[0]?.message ?? 'Parâmetros inválidos.';
}

/** Empty values (`?carrier=`) count as absent; only the first of repeated keys is read. */
export function paramsOf(sp: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of sp) if (v !== '' && !(k in out)) out[k] = v;
  return out;
}

/** Parses any extra schema over the same params (route-specific options), as HTTP 400 on error. */
export function parseParams<S extends z.ZodType>(schema: S, sp: URLSearchParams): z.infer<S> {
  const r = schema.safeParse(paramsOf(sp));
  if (!r.success) throw new ApiError(400, zodMessage(r.error));
  return r.data;
}

export function parseFilters(sp: URLSearchParams, now: Date = new Date()): ApiFilters {
  const v = parseParams(filtersSchema, sp);
  const today = todayLocal(now);
  const [from, to] = v.period === 'custom' ? [v.from!, v.to!] : [addDaysLocal(today, -(Number(v.period) - 1)), today];
  const filters: ApiFilters['filters'] = { from, to };
  if (v.flow) filters.flow = v.flow;
  if (v.carrier) filters.carrier = v.carrier;
  if (v.terminal) filters.terminal = v.terminal;
  if (v.port) filters.port = v.port;
  if (v.route) filters.route = v.route;
  return { period: v.period, filters };
}

/** Comex Stat slice in the URL (pt-BR names) → stored scope (docs/KPIS.md "Comércio exterior"). */
export const COMEX_SCOPES = { brasil: 'br_country', sc: 'sc_country', itajai: 'urf_detail', municipio: 'city_detail' } as const satisfies Record<
  string,
  ComexScope
>;
export const comexScopeSchema = z
  .enum(Object.keys(COMEX_SCOPES) as [keyof typeof COMEX_SCOPES, ...(keyof typeof COMEX_SCOPES)[]], {
    error: 'Recorte (scope) deve ser brasil, sc, itajai ou municipio.',
  })
  .default('itajai');
