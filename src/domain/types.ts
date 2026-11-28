/**
 * Domain row types: what the KPIs receive after the query layer has filtered and joined the database rows.
 * Pure types (no I/O). Zod equivalents in ./schemas.ts (schemas.test.ts keeps both in sync).
 *
 * Conventions (CLAUDE.md rules 4 and 5):
 * - `Instant`: ISO 8601 timestamp with offset ("2026-11-10T22:00:00-03:00" or "...Z"); stored as timestamptz.
 * - `LocalDate`: calendar date "yyyy-MM-dd" in America/Sao_Paulo; never shifted by time zone.
 * - Money: integer cents per currency (`*_cents`); public statistics (Comex Stat) come in US$ units.
 */

export type Instant = string;
export type LocalDate = string;
/** Month of a monthly statistic, "yyyy-MM". */
export type YearMonth = string;

export type Flow = 'import' | 'export';
export type Currency = 'USD' | 'BRL' | 'EUR';
export type DataSource = 'erp' | 'csv' | 'sim' | 'api';

/**
 * A booking / shipment. The milestone fields after `rolled` are joined by the query layer (first container,
 * declaration and terminal events of the shipment) and feed `stage_breakdown`; any of them may be missing.
 */
export type ShipmentRow = {
  id: string;
  flow: Flow;
  booking_ref?: string;
  carrier_id?: string | null;
  origin_locode: string;
  dest_locode: string;
  /** Vessel + voyage, used to count each vessel call once in schedule reliability. */
  vessel_voyage?: string | null;
  promised_date: LocalDate | null;
  etd: Instant | null;
  atd: Instant | null;
  /** First ETA informed by the carrier (schedule reliability compares against it, not the latest one). */
  eta_initial: Instant | null;
  ata: Instant | null;
  delivered_at: Instant | null;
  qty_ordered: number | null;
  qty_delivered: number | null;
  teus: number;
  contract_transit_days: number | null;
  rolled: boolean;
  source?: DataSource;
  berthed_at?: Instant | null;
  discharged_at?: Instant | null;
  registered_at?: Instant | null;
  channel_at?: Instant | null;
  released_at?: Instant | null;
  gate_out_at?: Instant | null;
};

/** One tariff band, indexed by excess day: day k (1-based) is charged at the band where from ≤ k ≤ to. */
export type TariffTier = { from: number; to: number | null; rate_cents: number };

/** `separate`: demurrage and detention each have their own free time. `combined`: a single free time for both. */
export type FreeMode = 'separate' | 'combined';

export type ContainerType = '20DC' | '40DC' | '40HC' | '20RF' | '40RF' | '45HC' | '20OT' | '40OT' | '20FR' | '40FR';

export type ContainerRow = {
  container_no?: string;
  shipment_id?: string | null;
  type?: ContainerType;
  carrier_id?: string | null;
  terminal_id?: string | null;
  discharged_at: Instant | null;
  gate_out_at: Instant | null;
  empty_returned_at: Instant | null;
  /** In `combined` mode this is the single free time for the whole use. */
  free_days_demurrage: number;
  free_days_detention: number;
  free_mode: FreeMode;
  /** Same bands for demurrage and detention (one contract per container). */
  tariff_tiers: TariffTier[];
  /** Contract currency of `tariff_tiers` (default USD). */
  currency?: Currency;
};

export type DeclarationKind = 'DUIMP' | 'DI' | 'DUE';
export type Channel = 'verde' | 'amarelo' | 'vermelho' | 'cinza';

export type DeclarationRow = {
  number?: string;
  kind: DeclarationKind;
  shipment_id?: string | null;
  registered_at: Instant | null;
  channel: Channel | null;
  channel_at: Instant | null;
  released_at: Instant | null;
};

export type InvoiceKind = 'demurrage' | 'detention';
export type InvoiceStatus = 'aberta' | 'paga' | 'contestada';

export type InvoiceRow = {
  invoice_no: string;
  container_no: string;
  kind: InvoiceKind;
  days: number;
  amount_cents: number;
  currency: Currency;
  invoice_date: LocalDate;
  status: InvoiceStatus;
};

/**
 * Slice of the Comex Stat base a row belongs to (docs/DATA_SOURCES.md §1). Rows of different scopes overlap
 * (Brazil by country vs. Brazil by URF are the same trade), so a KPI must receive rows of ONE scope.
 */
export type ComexScope = 'br_country' | 'br_state' | 'br_urf' | 'sc_country' | 'urf_detail' | 'city_detail';

/** One line of the Comex Stat monthly base (US$ and kg as published). */
export type ComexRow = {
  ym: YearMonth;
  flow: Flow;
  scope?: ComexScope;
  country_iso3?: string | null;
  ncm?: string | null;
  sh4?: string | null;
  uf?: string | null;
  /** Receita Federal unit (URF) code; Itajaí's code comes from /general/filters/urf, never hard-coded. */
  urf?: string | null;
  via?: string | null;
  municipality?: string | null;
  fob_usd: number;
  kg: number;
  freight_usd?: number | null;
};

/** One vessel call from ANTAQ (or a terminal event feed). */
export type PortCallRow = {
  port_locode?: string;
  terminal_id?: string | null;
  arrived_at: Instant | null;
  berthed_at: Instant | null;
  unberthed_at?: Instant | null;
  cargo_tonnes?: number | null;
};

/** Which row list a KPI reads (the API passes the matching list from `KpiInputs`). */
export type KpiInput = 'shipments' | 'containers' | 'declarations' | 'comex' | 'port_calls';

export type KpiInputs = {
  shipments?: readonly ShipmentRow[];
  containers?: readonly ContainerRow[];
  declarations?: readonly DeclarationRow[];
  comex?: readonly ComexRow[];
  port_calls?: readonly PortCallRow[];
};

export type KpiOpts = {
  /** Period, inclusive, in local dates. */
  from: LocalDate;
  to: LocalDate;
  /** "Now" for open containers (default: the real clock). */
  today?: Instant;
  /** Free-days threshold for "at risk" (default 3). */
  threshold?: number;
  /** Comex Stat URF code of Itajaí (share_itajai). */
  urf?: string;
};

/** `value` null = denominator zero (UI shows "—"), never 0. Lead-time averages also return p90. */
export type KpiResult<D = Record<string, unknown>> = {
  value: number | null;
  n: number;
  p90?: number | null;
  detail?: D;
};

/**
 * - `pct`: proportion bounded to [0, 1] (shown as %).
 * - `ratio`: unbounded ratio shown as % (e.g. free time usage can exceed 100%).
 * - `pct_change`: signed variation (−1 … +∞).
 * - `days`, `usd` (US$ units, not cents), `count`, `usd_per_kg`, `index` (HHI 0–10.000).
 */
export type KpiUnit = 'pct' | 'ratio' | 'pct_change' | 'days' | 'usd' | 'count' | 'usd_per_kg' | 'index';

export type KpiMeta = {
  id: string;
  name: string;
  unit: KpiUnit;
  better: 'higher' | 'lower';
  target: number | null;
  /** Which date places a row inside the period (docs/KPIS.md). */
  refDate: string;
  input: KpiInput;
  /**
   * Width of the "warn" band of the tone (domain/kpis/tone.ts), in the KPI's unit: how far on the wrong side of the
   * target still reads as attention instead of bad. Default: 0.07 (7 p.p.) for pct/ratio, 10% of the target otherwise.
   */
  toneBand?: number;
};
