/**
 * Validation of the four CSV uploads (prompt 11; templates in data/templates/). Pure: the server action passes what
 * the database knows (`ImportContext`) for the cross checks. Every problem is reported per line in pt-BR; a line
 * with any problem is not imported.
 * Cross-field rules come from src/domain/schemas.ts (e.g. "ATA anterior ao ATD"), so CSV, API and seed share them.
 */
import { parseCsv } from './csv';
import { isValidContainer } from '../iso6346';
import { containerSchema, invoiceSchema, shipmentSchema } from '../schemas';
import type { ContainerType, Currency, FreeMode, Instant, InvoiceKind, InvoiceStatus, LocalDate, ShipmentRow, TariffTier } from '../types';
import {
  boolCell,
  centsCell,
  enumCell,
  instantCell,
  intCell,
  localDateCell,
  numberCell,
  text,
  tiersCell,
  type Parsed,
} from './fields';

export const IMPORT_KINDS = ['embarques', 'conteineres', 'eventos', 'faturas'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const KIND_LABEL: Record<ImportKind, string> = {
  embarques: 'Embarques',
  conteineres: 'Contêineres',
  eventos: 'Eventos',
  faturas: 'Faturas de demurrage/detention',
};

/** What the database already has (all optional: without it, those checks are skipped). */
export type ImportContext = {
  ports?: ReadonlySet<string>;
  carriers?: ReadonlySet<string>;
  terminals?: ReadonlySet<string>;
  bookings?: ReadonlySet<string>;
  containers?: ReadonlySet<string>;
};

export type ImportError = { line: number; column?: string; value?: string; message: string };

export type ShipmentItem = Omit<ShipmentRow, 'id' | 'source'> & { booking_ref: string; terminal_id: string | null };
export type ContainerItem = {
  container_no: string;
  booking_ref: string;
  type: ContainerType;
  terminal_id: string | null;
  discharged_at: Instant | null;
  gate_out_at: Instant | null;
  empty_returned_at: Instant | null;
  free_days_demurrage: number;
  free_days_detention: number;
  free_mode: FreeMode;
  tariff_tiers: TariffTier[];
  currency: Currency;
};
export type EventItem = { booking_ref: string; event: EventName; occurred_at: Instant; location: string | null; note: string | null };
export type InvoiceItem = {
  invoice_no: string;
  container_no: string;
  kind: InvoiceKind;
  days: number;
  amount_cents: number;
  currency: Currency;
  invoice_date: LocalDate;
  status: InvoiceStatus;
};

export type ItemOf<K extends ImportKind> = K extends 'embarques'
  ? ShipmentItem
  : K extends 'conteineres'
    ? ContainerItem
    : K extends 'eventos'
      ? EventItem
      : InvoiceItem;

export type ImportResult<K extends ImportKind = ImportKind> = {
  kind: K;
  delimiter: ';' | ',';
  /** Data lines in the file. */
  total: number;
  /** Every line converted (values that failed stay as typed), for the preview. */
  rows: (Record<string, unknown> & { _line: number })[];
  valid: { line: number; item: ItemOf<K> }[];
  errors: ImportError[];
  /** Columns in the file that the template does not have (ignored, not an error). */
  ignoredColumns: string[];
};

export const EVENT_NAMES = [
  'berthed',
  'discharged',
  'declaration_registered',
  'channel_assigned',
  'released',
  'gate_out',
  'delivered',
  'empty_returned',
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

const CONTAINER_TYPES = ['20DC', '40DC', '40HC', '20RF', '40RF', '45HC', '20OT', '40OT', '20FR', '40FR'] as const;
const CURRENCIES = ['USD', 'BRL', 'EUR'] as const;

type Column = { name: string; required?: boolean; parse: (raw: string) => Parsed<unknown> };

const COLUMNS: Record<ImportKind, Column[]> = {
  embarques: [
    { name: 'booking_ref', required: true, parse: text },
    { name: 'flow', required: true, parse: (v) => enumCell(v, ['import', 'export'] as const, 'fluxo') },
    { name: 'carrier_id', parse: text },
    { name: 'terminal_id', parse: text },
    { name: 'origin_locode', required: true, parse: (v) => text(v.toUpperCase()) },
    { name: 'dest_locode', required: true, parse: (v) => text(v.toUpperCase()) },
    { name: 'vessel_voyage', parse: text },
    { name: 'etd', parse: instantCell },
    { name: 'atd', parse: instantCell },
    { name: 'eta_initial', parse: instantCell },
    { name: 'ata', parse: instantCell },
    { name: 'promised_date', parse: localDateCell },
    { name: 'delivered_at', parse: instantCell },
    { name: 'qty_ordered', parse: intCell },
    { name: 'qty_delivered', parse: intCell },
    { name: 'teus', parse: numberCell },
    { name: 'contract_transit_days', parse: intCell },
    { name: 'rolled', parse: boolCell },
  ],
  conteineres: [
    { name: 'container_no', required: true, parse: (v) => text(v.toUpperCase().replace(/\s/g, '')) },
    { name: 'booking_ref', required: true, parse: text },
    { name: 'type', required: true, parse: (v) => enumCell(v.toUpperCase(), CONTAINER_TYPES, 'tipo de contêiner') },
    { name: 'terminal_id', parse: text },
    { name: 'discharged_at', parse: instantCell },
    { name: 'gate_out_at', parse: instantCell },
    { name: 'empty_returned_at', parse: instantCell },
    { name: 'free_days_demurrage', required: true, parse: intCell },
    { name: 'free_days_detention', required: true, parse: intCell },
    { name: 'free_mode', parse: (v) => enumCell(v, ['separate', 'combined'] as const, 'free_mode') },
    { name: 'tariff_tiers', required: true, parse: tiersCell },
    { name: 'currency', parse: (v) => enumCell(v.toUpperCase(), CURRENCIES, 'moeda') },
  ],
  eventos: [
    { name: 'booking_ref', required: true, parse: text },
    { name: 'event', required: true, parse: (v) => enumCell(v, EVENT_NAMES, 'evento') },
    { name: 'occurred_at', required: true, parse: instantCell },
    { name: 'location', parse: (v) => text(v.toUpperCase()) },
    { name: 'note', parse: text },
  ],
  faturas: [
    { name: 'invoice_no', required: true, parse: text },
    { name: 'container_no', required: true, parse: (v) => text(v.toUpperCase().replace(/\s/g, '')) },
    { name: 'kind', required: true, parse: (v) => enumCell(v, ['demurrage', 'detention'] as const, 'tipo de fatura') },
    { name: 'days', required: true, parse: intCell },
    { name: 'amount', required: true, parse: centsCell },
    { name: 'currency', required: true, parse: (v) => enumCell(v.toUpperCase(), CURRENCIES, 'moeda') },
    { name: 'invoice_date', required: true, parse: localDateCell },
    { name: 'status', required: true, parse: (v) => enumCell(v, ['aberta', 'paga', 'contestada'] as const, 'status') },
  ],
};

/** Columns of a template, in order (used by the page and the docs). */
export const columnsOf = (kind: ImportKind) => COLUMNS[kind].map((c) => ({ name: c.name, required: !!c.required }));

/** Natural key of a line, for duplicates inside the same file. */
const KEY: Record<ImportKind, (r: Record<string, unknown>) => string> = {
  embarques: (r) => String(r.booking_ref),
  conteineres: (r) => String(r.container_no),
  eventos: (r) => `${r.booking_ref}|${r.event}|${r.occurred_at}`,
  faturas: (r) => String(r.invoice_no),
};

type Check = (r: Record<string, unknown>, ctx: ImportContext) => { column: string; message: string }[];

const has = (set: ReadonlySet<string> | undefined, v: unknown) => !set || v === null || v === undefined || set.has(String(v));

/** Builds the domain item and returns schema/context problems. */
const BUILD: Record<ImportKind, { item: (r: Record<string, unknown>) => unknown; check: Check }> = {
  embarques: {
    item: (r) => ({
      booking_ref: r.booking_ref,
      flow: r.flow,
      carrier_id: r.carrier_id ?? null,
      terminal_id: r.terminal_id ?? null,
      origin_locode: r.origin_locode,
      dest_locode: r.dest_locode,
      vessel_voyage: r.vessel_voyage ?? null,
      promised_date: r.promised_date ?? null,
      etd: r.etd ?? null,
      atd: r.atd ?? null,
      eta_initial: r.eta_initial ?? null,
      ata: r.ata ?? null,
      delivered_at: r.delivered_at ?? null,
      qty_ordered: r.qty_ordered ?? null,
      qty_delivered: r.qty_delivered ?? null,
      teus: r.teus ?? 0,
      contract_transit_days: r.contract_transit_days ?? null,
      rolled: r.rolled ?? false,
    }),
    check: (r, ctx) => {
      const out = schemaIssues(shipmentSchema, { id: 'csv', source: 'csv', ...BUILD.embarques.item(r) as object });
      for (const col of ['origin_locode', 'dest_locode'] as const) {
        if (!has(ctx.ports, r[col])) out.push({ column: col, message: `porto ${String(r[col])} não cadastrado` });
      }
      if (!has(ctx.carriers, r.carrier_id)) out.push({ column: 'carrier_id', message: `armador ${String(r.carrier_id)} não cadastrado` });
      if (!has(ctx.terminals, r.terminal_id)) out.push({ column: 'terminal_id', message: `terminal ${String(r.terminal_id)} não cadastrado` });
      return out;
    },
  },
  conteineres: {
    item: (r) => ({
      container_no: r.container_no,
      booking_ref: r.booking_ref,
      type: r.type,
      terminal_id: r.terminal_id ?? null,
      discharged_at: r.discharged_at ?? null,
      gate_out_at: r.gate_out_at ?? null,
      empty_returned_at: r.empty_returned_at ?? null,
      free_days_demurrage: r.free_days_demurrage,
      free_days_detention: r.free_days_detention,
      free_mode: r.free_mode ?? 'separate',
      tariff_tiers: r.tariff_tiers,
      currency: r.currency ?? 'USD',
    }),
    check: (r, ctx) => {
      const { booking_ref: _b, ...row } = BUILD.conteineres.item(r) as ContainerItem;
      void _b;
      const out = schemaIssues(containerSchema, row);
      if (typeof r.container_no === 'string' && !isValidContainer(r.container_no)) {
        out.push({ column: 'container_no', message: `número de contêiner ${r.container_no} inválido (ISO 6346: 4 letras, 7 dígitos e dígito verificador)` });
      }
      if (!has(ctx.bookings, r.booking_ref)) out.push({ column: 'booking_ref', message: `embarque ${String(r.booking_ref)} não encontrado (importe os embarques antes)` });
      if (!has(ctx.terminals, r.terminal_id)) out.push({ column: 'terminal_id', message: `terminal ${String(r.terminal_id)} não cadastrado` });
      return out;
    },
  },
  eventos: {
    item: (r) => ({ booking_ref: r.booking_ref, event: r.event, occurred_at: r.occurred_at, location: r.location ?? null, note: r.note ?? null }),
    check: (r, ctx) => (has(ctx.bookings, r.booking_ref) ? [] : [{ column: 'booking_ref', message: `embarque ${String(r.booking_ref)} não encontrado` }]),
  },
  faturas: {
    item: (r) => ({
      invoice_no: r.invoice_no,
      container_no: r.container_no,
      kind: r.kind,
      days: r.days,
      amount_cents: r.amount,
      currency: r.currency,
      invoice_date: r.invoice_date,
      status: r.status,
    }),
    check: (r, ctx) => {
      const out = schemaIssues(invoiceSchema, BUILD.faturas.item(r));
      if (typeof r.container_no === 'string' && !isValidContainer(r.container_no)) out.push({ column: 'container_no', message: `número de contêiner ${r.container_no} inválido (ISO 6346)` });
      else if (!has(ctx.containers, r.container_no)) out.push({ column: 'container_no', message: `contêiner ${String(r.container_no)} não encontrado (importe os contêineres antes)` });
      return out;
    },
  },
};

function schemaIssues(schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, v: unknown) {
  const r = schema.safeParse(v);
  if (r.success) return [];
  return r.error!.issues.map((i) => ({ column: String(i.path[0] ?? ''), message: i.message }));
}

export function validateCsv<K extends ImportKind>(kind: K, input: string, ctx: ImportContext = {}): ImportResult<K> {
  const csv = parseCsv(input);
  const specs = COLUMNS[kind];
  const known = new Set(specs.map((s) => s.name));
  const index = new Map(csv.header.map((h, i) => [h.toLowerCase(), i]));
  const errors: ImportError[] = [];
  const missing = specs.filter((s) => s.required && !index.has(s.name));
  for (const m of missing) errors.push({ line: 1, column: m.name, message: `coluna obrigatória ausente: ${m.name}` });
  const ignoredColumns = csv.header.filter((h) => h && !known.has(h.toLowerCase()));

  const rows: ImportResult<K>['rows'] = [];
  const valid: ImportResult<K>['valid'] = [];
  const firstLineOf = new Map<string, number>();

  for (const rec of csv.records) {
    const row: Record<string, unknown> & { _line: number } = { _line: rec.line };
    const lineErrors: ImportError[] = [];
    for (const s of specs) {
      const i = index.get(s.name);
      const raw = i === undefined ? '' : (rec.cells[i] ?? '');
      const p = s.parse(raw);
      if (!p.ok) {
        row[s.name] = raw.trim();
        lineErrors.push({ line: rec.line, column: s.name, value: raw.trim(), message: p.error });
      } else {
        row[s.name] = p.value;
        if (s.required && p.value === null && i !== undefined) lineErrors.push({ line: rec.line, column: s.name, message: `${s.name} é obrigatório` });
      }
    }
    if (!missing.length && !lineErrors.length) {
      const key = KEY[kind](row);
      const first = firstLineOf.get(key);
      if (first !== undefined) lineErrors.push({ line: rec.line, message: `linha repetida: mesma chave da linha ${first}` });
      else firstLineOf.set(key, rec.line);
      for (const issue of BUILD[kind].check(row, ctx)) {
        lineErrors.push({ line: rec.line, ...(issue.column ? { column: issue.column } : {}), message: issue.message });
      }
    }
    rows.push(row);
    errors.push(...lineErrors);
    if (!missing.length && !lineErrors.length) valid.push({ line: rec.line, item: BUILD[kind].item(row) as ItemOf<K> });
  }
  if (!csv.records.length && !missing.length) errors.push({ line: 1, message: 'o arquivo não tem linhas de dados' });
  return { kind, delimiter: csv.delimiter, total: csv.records.length, rows, valid, errors, ignoredColumns };
}
