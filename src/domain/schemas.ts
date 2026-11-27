/**
 * Zod schemas equivalent to ./types.ts (schemas.test.ts checks they stay in sync). Used by CSV uploads and the
 * API to validate everything that comes in (CLAUDE.md). Cross-field messages are in pt-BR: the importer shows
 * them per line ("linha 12: ATA anterior ao ATD").
 */
import { z } from 'zod';
import { assertTiers } from './demurrage';
import type {
  ComexRow,
  ContainerRow,
  DeclarationRow,
  InvoiceRow,
  KpiOpts,
  PortCallRow,
  ShipmentRow,
  TariffTier,
} from './types';

export const instantSchema = z.iso.datetime({
  offset: true,
  error: 'data e hora inválida (use ISO 8601 com fuso, ex.: 2026-11-10T08:00:00-03:00)',
});
export const localDateSchema = z.iso.date({ error: 'data inválida (use aaaa-mm-dd)' });
const maybeInstant = instantSchema.nullable();
const optInstant = maybeInstant.exactOptional();
const optText = z.string().nullable().exactOptional();
const count = z.number().int().nonnegative();

export const flowSchema = z.enum(['import', 'export'], { error: 'fluxo deve ser import ou export' });
export const currencySchema = z.enum(['USD', 'BRL', 'EUR'], { error: 'moeda deve ser USD, BRL ou EUR' });
export const channelSchema = z.enum(['verde', 'amarelo', 'vermelho', 'cinza'], { error: 'canal inválido' });
export const containerTypeSchema = z.enum(['20DC', '40DC', '40HC', '20RF', '40RF', '45HC', '20OT', '40OT', '20FR', '40FR'], {
  error: 'tipo de contêiner inválido',
});

/** a ≤ b when both are present (instants compared as moments, not strings). */
const ordered = (a: string | null | undefined, b: string | null | undefined) =>
  !a || !b || Date.parse(a) <= Date.parse(b);

type Rule<T> = [check: (v: T) => boolean, message: string, path: string];

function rules<T>(list: Rule<T>[]) {
  return (v: T, ctx: z.core.$RefinementCtx<T>) => {
    for (const [check, message, path] of list) {
      if (!check(v)) ctx.addIssue({ code: 'custom', message, path: [path] });
    }
  };
}

export const tariffTierSchema = z.object({
  from: z.number().int().positive(),
  to: z.number().int().positive().nullable(),
  rate_cents: count,
}) satisfies z.ZodType<TariffTier>;

export const tariffTiersSchema = z.array(tariffTierSchema).superRefine((tiers, ctx) => {
  try {
    assertTiers(tiers);
  } catch (e) {
    ctx.addIssue({ code: 'custom', message: `faixas de tarifa inválidas: ${(e as Error).message}` });
  }
});

export const shipmentSchema = z
  .object({
    id: z.string().min(1),
    flow: flowSchema,
    booking_ref: z.string().min(1).exactOptional(),
    carrier_id: optText,
    origin_locode: z.string().length(5, { error: 'UN/LOCODE tem 5 caracteres' }),
    dest_locode: z.string().length(5, { error: 'UN/LOCODE tem 5 caracteres' }),
    vessel_voyage: optText,
    promised_date: localDateSchema.nullable(),
    etd: maybeInstant,
    atd: maybeInstant,
    eta_initial: maybeInstant,
    ata: maybeInstant,
    delivered_at: maybeInstant,
    qty_ordered: count.nullable(),
    qty_delivered: count.nullable(),
    teus: z.number().nonnegative(),
    contract_transit_days: count.nullable(),
    rolled: z.boolean(),
    source: z.enum(['erp', 'csv', 'sim', 'api']).exactOptional(),
    berthed_at: optInstant,
    discharged_at: optInstant,
    registered_at: optInstant,
    channel_at: optInstant,
    released_at: optInstant,
    gate_out_at: optInstant,
  })
  .superRefine(
    rules<ShipmentRow>([
      [(s) => ordered(s.atd, s.ata), 'ATA anterior ao ATD', 'ata'],
      [(s) => ordered(s.ata, s.delivered_at), 'entrega anterior à ATA', 'delivered_at'],
      [(s) => ordered(s.atd, s.delivered_at), 'entrega anterior ao ATD', 'delivered_at'],
    ]),
  ) satisfies z.ZodType<ShipmentRow>;

export const containerSchema = z
  .object({
    container_no: z.string().min(1).exactOptional(),
    shipment_id: optText,
    type: containerTypeSchema.exactOptional(),
    carrier_id: optText,
    terminal_id: optText,
    discharged_at: maybeInstant,
    gate_out_at: maybeInstant,
    empty_returned_at: maybeInstant,
    free_days_demurrage: count,
    free_days_detention: count,
    free_mode: z.enum(['separate', 'combined'], { error: 'free_mode deve ser separate ou combined' }),
    tariff_tiers: tariffTiersSchema,
    currency: currencySchema.exactOptional(),
  })
  .superRefine(
    rules<ContainerRow>([
      [(c) => !c.gate_out_at || !!c.discharged_at, 'saída do terminal sem data de descarga', 'gate_out_at'],
      [(c) => !c.empty_returned_at || !!c.gate_out_at, 'devolução do vazio sem saída do terminal', 'empty_returned_at'],
      [(c) => ordered(c.discharged_at, c.gate_out_at), 'saída do terminal anterior à descarga', 'gate_out_at'],
      [(c) => ordered(c.gate_out_at, c.empty_returned_at), 'devolução do vazio anterior à saída', 'empty_returned_at'],
    ]),
  ) satisfies z.ZodType<ContainerRow>;

export const declarationSchema = z
  .object({
    number: z.string().min(1).exactOptional(),
    kind: z.enum(['DUIMP', 'DI', 'DUE'], { error: 'tipo de declaração deve ser DUIMP, DI ou DUE' }),
    shipment_id: optText,
    registered_at: maybeInstant,
    channel: channelSchema.nullable(),
    channel_at: maybeInstant,
    released_at: maybeInstant,
  })
  .superRefine(
    rules<DeclarationRow>([
      [(d) => ordered(d.registered_at, d.channel_at), 'parametrização anterior ao registro', 'channel_at'],
      [(d) => ordered(d.registered_at, d.released_at), 'liberação anterior ao registro', 'released_at'],
    ]),
  ) satisfies z.ZodType<DeclarationRow>;

export const invoiceSchema = z.object({
  invoice_no: z.string().min(1),
  container_no: z.string().min(1),
  kind: z.enum(['demurrage', 'detention'], { error: 'tipo de fatura deve ser demurrage ou detention' }),
  days: count,
  amount_cents: count,
  currency: currencySchema,
  invoice_date: localDateSchema,
  status: z.enum(['aberta', 'paga', 'contestada'], { error: 'status deve ser aberta, paga ou contestada' }),
}) satisfies z.ZodType<InvoiceRow>;

export const comexSchema = z.object({
  ym: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'mês inválido (use aaaa-mm)' }),
  flow: flowSchema,
  scope: z.enum(['br_country', 'br_state', 'br_urf', 'sc_country', 'urf_detail', 'city_detail']).exactOptional(),
  country_iso3: optText,
  ncm: optText,
  sh4: optText,
  uf: optText,
  urf: optText,
  via: optText,
  municipality: optText,
  fob_usd: z.number().nonnegative(),
  kg: z.number().nonnegative(),
  freight_usd: z.number().nonnegative().nullable().exactOptional(),
}) satisfies z.ZodType<ComexRow>;

export const portCallSchema = z
  .object({
    port_locode: z.string().length(5).exactOptional(),
    terminal_id: optText,
    arrived_at: maybeInstant,
    berthed_at: maybeInstant,
    unberthed_at: optInstant,
    cargo_tonnes: z.number().nonnegative().nullable().exactOptional(),
  })
  .superRefine(
    rules<PortCallRow>([
      [(p) => ordered(p.arrived_at, p.berthed_at), 'atracação anterior à chegada', 'berthed_at'],
      [(p) => ordered(p.berthed_at, p.unberthed_at), 'desatracação anterior à atracação', 'unberthed_at'],
    ]),
  ) satisfies z.ZodType<PortCallRow>;

export const kpiOptsSchema = z
  .object({
    from: localDateSchema,
    to: localDateSchema,
    today: instantSchema.exactOptional(),
    threshold: z.number().int().nonnegative().exactOptional(),
    urf: z.string().min(1).exactOptional(),
  })
  .refine((o) => o.from <= o.to, { error: 'período inválido: início depois do fim', path: ['to'] }) satisfies z.ZodType<KpiOpts>;
