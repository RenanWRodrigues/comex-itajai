/**
 * Database schema (docs/ARCHITECTURE.md "Modelo de dados"). Conventions (CLAUDE.md rules 4–5):
 * - instants are `timestamptz`; local calendar dates are `date` (strings "yyyy-MM-dd");
 * - money is integer cents (`bigint`) next to its `currency`; Comex Stat values (US$) are stored as cents too;
 * - every table fed from outside has a natural unique key so ingestion can upsert idempotently.
 * Enumerations are `text` + `check` (easier to evolve than Postgres enums).
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  Channel,
  ComexScope,
  ContainerType,
  Currency,
  DataSource,
  DeclarationKind,
  Flow,
  FreeMode,
  InvoiceKind,
  InvoiceStatus,
  TariffTier,
} from '@/domain/types';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();
const cents = (name: string) => bigint(name, { mode: 'number' });
const inList = (col: string, values: readonly string[]) => sql.raw(`${col} in (${values.map((v) => `'${v}'`).join(', ')})`);

export const FLOWS = ['import', 'export'] as const satisfies readonly Flow[];
export const CURRENCIES = ['USD', 'BRL', 'EUR'] as const satisfies readonly Currency[];
export const SOURCES = ['erp', 'csv', 'sim', 'api'] as const satisfies readonly DataSource[];
export const COMEX_SCOPES = ['br_country', 'br_state', 'br_urf', 'sc_country', 'urf_detail', 'city_detail'] as const satisfies readonly ComexScope[];

/* ---------- reference data ---------- */

export const ports = pgTable('ports', {
  locode: text('locode').primaryKey(), // UN/LOCODE, e.g. BRITJ
  name: text('name').notNull(),
  lat: doublePrecision('lat').notNull(),
  lon: doublePrecision('lon').notNull(),
  country_iso3: text('country_iso3').notNull(),
});

export const carriers = pgTable('carriers', {
  id: text('id').primaryKey(), // generic in simulated data: A–F (CLAUDE.md rule 6)
  name: text('name').notNull(),
  free_days_demurrage: integer('free_days_demurrage').notNull(),
  free_days_detention: integer('free_days_detention').notNull(),
  free_mode: text('free_mode').$type<FreeMode>().notNull().default('separate'),
  /** Per-TEU daily tariff bands; a container's bands are these times its TEUs. */
  tariff_tiers_per_teu: jsonb('tariff_tiers_per_teu').$type<TariffTier[]>().notNull(),
  currency: text('currency').$type<Currency>().notNull().default('USD'),
});

export const terminals = pgTable('terminals', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  port_locode: text('port_locode')
    .notNull()
    .references(() => ports.locode),
});

/** Sea route from the Itajaí–Navegantes complex to a foreign port (one per port). */
export const routes = pgTable('routes', {
  id: text('id').primaryKey(),
  port_locode: text('port_locode')
    .notNull()
    .unique()
    .references(() => ports.locode),
  contract_transit_days: integer('contract_transit_days').notNull(),
});

export const route_waypoints = pgTable(
  'route_waypoints',
  {
    route_id: text('route_id')
      .notNull()
      .references(() => routes.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    lon: doublePrecision('lon').notNull(),
    lat: doublePrecision('lat').notNull(),
  },
  (t) => [primaryKey({ columns: [t.route_id, t.seq] })],
);

/* ---------- operational data (company) ---------- */

export const shipments = pgTable(
  'shipments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    booking_ref: text('booking_ref').notNull().unique(),
    flow: text('flow').$type<Flow>().notNull(),
    carrier_id: text('carrier_id').references(() => carriers.id),
    /** Terminal of the complex the cargo goes through (gate-in for exports, discharge for imports). */
    terminal_id: text('terminal_id').references(() => terminals.id),
    origin_locode: text('origin_locode')
      .notNull()
      .references(() => ports.locode),
    dest_locode: text('dest_locode')
      .notNull()
      .references(() => ports.locode),
    vessel_voyage: text('vessel_voyage'),
    promised_date: date('promised_date', { mode: 'string' }),
    etd: ts('etd'),
    atd: ts('atd'),
    eta_initial: ts('eta_initial'),
    ata: ts('ata'),
    delivered_at: ts('delivered_at'),
    qty_ordered: integer('qty_ordered'),
    qty_delivered: integer('qty_delivered'),
    teus: numeric('teus', { precision: 8, scale: 2, mode: 'number' }).notNull().default(0),
    contract_transit_days: integer('contract_transit_days'),
    rolled: boolean('rolled').notNull().default(false),
    source: text('source').$type<DataSource>().notNull(),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    check('shipments_flow', inList('flow', FLOWS)),
    check('shipments_source', inList('source', SOURCES)),
    check('shipments_atd_ata', sql`${t.ata} is null or ${t.atd} is null or ${t.ata} >= ${t.atd}`),
    index('shipments_carrier_idx').on(t.carrier_id),
    index('shipments_atd_idx').on(t.atd),
    index('shipments_promised_idx').on(t.promised_date),
  ],
);

export const shipment_events = pgTable(
  'shipment_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    shipment_id: uuid('shipment_id')
      .notNull()
      .references(() => shipments.id, { onDelete: 'cascade' }),
    event: text('event').notNull(), // berthed, declaration_registered, delivered…
    occurred_at: ts('occurred_at').notNull(),
    location: text('location'),
    note: text('note'),
    source: text('source').$type<DataSource>().notNull(),
  },
  (t) => [unique('shipment_events_natural').on(t.shipment_id, t.event, t.occurred_at)],
);

export const containers = pgTable(
  'containers',
  {
    container_no: text('container_no').primaryKey(), // ISO 6346
    shipment_id: uuid('shipment_id').references(() => shipments.id, { onDelete: 'cascade' }),
    type: text('type').$type<ContainerType>().notNull(),
    terminal_id: text('terminal_id').references(() => terminals.id),
    discharged_at: ts('discharged_at'),
    gate_out_at: ts('gate_out_at'),
    empty_returned_at: ts('empty_returned_at'),
    free_days_demurrage: integer('free_days_demurrage').notNull(),
    free_days_detention: integer('free_days_detention').notNull(),
    free_mode: text('free_mode').$type<FreeMode>().notNull().default('separate'),
    tariff_tiers: jsonb('tariff_tiers').$type<TariffTier[]>().notNull(),
    currency: text('currency').$type<Currency>().notNull().default('USD'),
    source: text('source').$type<DataSource>().notNull(),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    check('containers_free_mode', inList('free_mode', ['separate', 'combined'])),
    check('containers_currency', inList('currency', CURRENCIES)),
    index('containers_shipment_idx').on(t.shipment_id),
    index('containers_open_idx').on(t.discharged_at).where(sql`${t.empty_returned_at} is null`),
  ],
);

export const customs_declarations = pgTable(
  'customs_declarations',
  {
    number: text('number').primaryKey(),
    kind: text('kind').$type<DeclarationKind>().notNull(),
    shipment_id: uuid('shipment_id').references(() => shipments.id, { onDelete: 'cascade' }),
    registered_at: ts('registered_at'),
    channel: text('channel').$type<Channel>(),
    channel_at: ts('channel_at'),
    released_at: ts('released_at'),
    source: text('source').$type<DataSource>().notNull(),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    check('declarations_kind', inList('kind', ['DUIMP', 'DI', 'DUE'])),
    check('declarations_channel', sql`${t.channel} is null or ${inList('channel', ['verde', 'amarelo', 'vermelho', 'cinza'])}`),
    index('declarations_shipment_idx').on(t.shipment_id),
  ],
);

export const demurrage_invoices = pgTable(
  'demurrage_invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    invoice_no: text('invoice_no').notNull().unique(),
    container_no: text('container_no')
      .notNull()
      .references(() => containers.container_no, { onDelete: 'cascade' }),
    kind: text('kind').$type<InvoiceKind>().notNull(),
    days: integer('days').notNull(),
    amount_cents: cents('amount_cents').notNull(),
    currency: text('currency').$type<Currency>().notNull(),
    invoice_date: date('invoice_date', { mode: 'string' }).notNull(),
    status: text('status').$type<InvoiceStatus>().notNull(),
    source: text('source').$type<DataSource>().notNull(),
  },
  (t) => [
    check('invoices_kind', inList('kind', ['demurrage', 'detention'])),
    check('invoices_status', inList('status', ['aberta', 'paga', 'contestada'])),
    check('invoices_amount', sql`${t.amount_cents} >= 0`),
  ],
);

/* ---------- public statistics ---------- */

export const comex_monthly = pgTable(
  'comex_monthly',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ym: text('ym').notNull(), // "yyyy-MM"
    flow: text('flow').$type<Flow>().notNull(),
    /** Slice of the base (br_country, urf_detail…): rows of different scopes overlap and are never summed together. */
    scope: text('scope').$type<ComexScope>().notNull(),
    country_iso3: text('country_iso3'),
    sh4: text('sh4'),
    ncm: text('ncm'),
    uf: text('uf'),
    urf: text('urf'),
    via: text('via'),
    municipality: text('municipality'),
    fob_cents: cents('fob_cents').notNull(),
    kg: numeric('kg', { precision: 18, scale: 3, mode: 'number' }).notNull(),
    freight_cents: cents('freight_cents'),
    updated_at: updatedAt(),
  },
  (t) => [
    unique('comex_monthly_natural')
      .on(t.scope, t.ym, t.flow, t.country_iso3, t.sh4, t.uf, t.urf, t.via, t.municipality)
      .nullsNotDistinct(),
    check('comex_flow', inList('flow', FLOWS)),
    check('comex_scope', inList('scope', COMEX_SCOPES)),
    index('comex_scope_ym_idx').on(t.scope, t.flow, t.ym),
  ],
);

export const port_calls = pgTable(
  'port_calls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    external_id: text('external_id').notNull().unique(), // ANTAQ IDAtracacao
    port_locode: text('port_locode').notNull(),
    terminal_id: text('terminal_id'),
    vessel: text('vessel'),
    arrived_at: ts('arrived_at'),
    berthed_at: ts('berthed_at'),
    unberthed_at: ts('unberthed_at'),
    cargo_tonnes: numeric('cargo_tonnes', { precision: 14, scale: 3, mode: 'number' }),
  },
  (t) => [index('port_calls_port_berthed_idx').on(t.port_locode, t.berthed_at)],
);

export const fx_rates = pgTable(
  'fx_rates',
  {
    date: date('date', { mode: 'string' }).notNull(),
    currency: text('currency').$type<Currency>().notNull(),
    buy: numeric('buy', { precision: 12, scale: 6, mode: 'number' }).notNull(),
    sell: numeric('sell', { precision: 12, scale: 6, mode: 'number' }).notNull(),
    source: text('source').notNull().default('bcb-ptax'),
  },
  (t) => [primaryKey({ columns: [t.date, t.currency] })],
);

/**
 * Codes discovered from the sources (never hard-coded): e.g. kind 'urf' key 'itajai' → '0927800',
 * kind 'country' key '160' (Receita) → 'CHN'. Refreshed by the ingestion when stale.
 */
export const ref_codes = pgTable(
  'ref_codes',
  {
    source: text('source').notNull(), // comexstat
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    code: text('code').notNull(),
    label: text('label'),
    updated_at: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.source, t.kind, t.key] })],
);

/* ---------- operations ---------- */

export const ingestion_runs = pgTable(
  'ingestion_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    source: text('source').notNull(), // comexstat | antaq | bcb | siscomex | csv | sim
    started_at: ts('started_at').notNull().defaultNow(),
    finished_at: ts('finished_at'),
    rows: integer('rows').notNull().default(0),
    status: text('status').$type<'running' | 'ok' | 'error'>().notNull().default('running'),
    error: text('error'),
    actor: text('actor'), // user e-mail for CSV uploads, "cron" for scheduled runs
  },
  (t) => [
    check('ingestion_status', inList('status', ['running', 'ok', 'error'])),
    index('ingestion_source_started_idx').on(t.source, t.started_at),
  ],
);

export const data_quality_issues = pgTable(
  'data_quality_issues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    run_id: uuid('run_id').references(() => ingestion_runs.id, { onDelete: 'cascade' }),
    source: text('source').notNull(),
    entity: text('entity').notNull(), // shipment, container…
    entity_key: text('entity_key'),
    rule: text('rule').notNull(),
    /** error = wrong data that distorts a KPI; warning = suspicious or late; info = for the record. */
    severity: text('severity').$type<'error' | 'warning' | 'info'>().notNull().default('warning'),
    message: text('message').notNull(), // pt-BR
    detected_at: ts('detected_at').notNull().defaultNow(),
    resolved_at: ts('resolved_at'),
  },
  (t) => [
    index('dq_open_idx').on(t.source).where(sql`${t.resolved_at} is null`),
    check('dq_severity', inList('severity', ['error', 'warning', 'info'])),
  ],
);

export const alerts_sent = pgTable(
  'alerts_sent',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    container_no: text('container_no')
      .notNull()
      .references(() => containers.container_no, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // free_time
    channel: text('channel').notNull(), // email | teams
    sent_on: date('sent_on', { mode: 'string' }).notNull(),
    sent_at: ts('sent_at').notNull().defaultNow(),
    remaining_days: integer('remaining_days'),
  },
  // At most one alert per container, kind and channel per local day.
  (t) => [unique('alerts_once_a_day').on(t.container_no, t.kind, t.channel, t.sent_on)],
);

/**
 * People who can sign in (prompt 19, Auth.js). Property names `emailVerified` and `image` are the ones the Auth.js
 * Drizzle adapter reads; `role` is ours (viewer | admin).
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    name: text('name'),
    emailVerified: ts('email_verified'),
    image: text('image'),
    role: text('role').$type<'viewer' | 'admin'>().notNull().default('viewer'),
    created_at: createdAt(),
  },
  () => [check('users_role', inList('role', ['viewer', 'admin']))],
);

/** OAuth accounts of the Auth.js adapter (unused by the e-mail login, required by the adapter). */
export const accounts = pgTable(
  'accounts',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    provider: text('provider').notNull(),
    providerAccountId: text('provider_account_id').notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: text('token_type'),
    scope: text('scope'),
    id_token: text('id_token'),
    session_state: text('session_state'),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

/** Database sessions (Auth.js): the cookie holds only the random token; expiry and user come from here. */
export const sessions = pgTable(
  'sessions',
  {
    sessionToken: text('session_token').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expires: ts('expires').notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** One-time tokens of the magic links (Auth.js stores them hashed). */
export const verification_tokens = pgTable(
  'verification_tokens',
  {
    identifier: text('identifier').notNull(),
    token: text('token').notNull(),
    expires: ts('expires').notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);
