/**
 * Data-quality rules (prompt 12). Pure functions over rows already read from the database; `runQuality` stores the
 * result in data_quality_issues. Severity: `error` = wrong data that distorts a KPI, `warning` = suspicious or late.
 * Messages in pt-BR, refs are natural keys (booking, container number, invoice number, source).
 */
import { computeContainerDD } from '@/domain/demurrage';
import type { ContainerRow, Instant, InvoiceRow, ShipmentRow } from '@/domain/types';

export type Severity = 'error' | 'warning' | 'info';
export type Entity = 'shipment' | 'container' | 'invoice' | 'source';
export type RuleIssue = { rule: string; severity: Severity; entity: Entity; ref: string; message: string };

type ShipmentLike = Pick<ShipmentRow, 'atd' | 'ata' | 'delivered_at'> & { booking_ref: string };
type ContainerLike = Pick<ContainerRow, 'discharged_at' | 'gate_out_at' | 'empty_returned_at'> & { container_no: string };

const t = (v: Instant | null | undefined) => (v ? Date.parse(v) : null);

/** a < b < c … for every pair of present timestamps, in order; returns the first broken pair. */
function brokenPair(steps: [string, Instant | null | undefined][]): [string, string] | null {
  const present = steps.filter(([, v]) => v);
  for (let i = 1; i < present.length; i++) {
    if (t(present[i]![1])! < t(present[i - 1]![1])!) return [present[i - 1]![0], present[i]![0]];
  }
  return null;
}

/** Shipments: atd ≤ ata ≤ delivered. Containers: discharged ≤ gate-out ≤ empty return. */
export function checkTemporalOrder(rows: readonly (ShipmentLike | ContainerLike)[]): RuleIssue[] {
  const out: RuleIssue[] = [];
  for (const r of rows) {
    if ('container_no' in r) {
      const b = brokenPair([
        ['descarga', r.discharged_at],
        ['saída do terminal', r.gate_out_at],
        ['devolução do vazio', r.empty_returned_at],
      ]);
      if (b) out.push({ rule: 'temporal_order', severity: 'error', entity: 'container', ref: r.container_no, message: `Contêiner ${r.container_no}: ${b[1]} anterior à ${b[0]}.` });
    } else {
      const b = brokenPair([
        ['ATD', r.atd],
        ['ATA', r.ata],
        ['entrega', r.delivered_at],
      ]);
      if (b) out.push({ rule: 'temporal_order', severity: 'error', entity: 'shipment', ref: r.booking_ref, message: `Embarque ${r.booking_ref}: ${b[1]} anterior ao ${b[0]}.` });
    }
  }
  return out;
}

export function checkOrphanContainers(containers: readonly (ContainerLike & { shipment_id: string | null })[]): RuleIssue[] {
  return containers
    .filter((c) => !c.shipment_id)
    .map((c) => ({ rule: 'container_sem_embarque', severity: 'warning' as const, entity: 'container' as const, ref: c.container_no, message: `Contêiner ${c.container_no} sem embarque: fica fora dos KPIs por armador e rota.` }));
}

/**
 * Probable duplicates the unique keys cannot catch: bookings that differ only by case/spaces, and invoices of the
 * same container, kind, date and days with different numbers.
 */
export function checkDuplicates(input: { shipments: readonly { booking_ref: string }[]; invoices: readonly InvoiceRow[] }): RuleIssue[] {
  const out: RuleIssue[] = [];
  const byNorm = new Map<string, string[]>();
  for (const s of input.shipments) {
    const k = s.booking_ref.replace(/\s+/g, '').toUpperCase();
    byNorm.set(k, [...(byNorm.get(k) ?? []), s.booking_ref]);
  }
  for (const refs of byNorm.values()) {
    if (refs.length > 1) {
      out.push({ rule: 'duplicidade', severity: 'warning', entity: 'shipment', ref: refs[1]!, message: `Reservas parecidas demais (${refs.join(', ')}): provavelmente o mesmo embarque cadastrado duas vezes.` });
    }
  }
  const byInvoice = new Map<string, string[]>();
  for (const i of input.invoices) {
    const k = `${i.container_no}|${i.kind}|${i.invoice_date}|${i.days}`;
    byInvoice.set(k, [...(byInvoice.get(k) ?? []), i.invoice_no]);
  }
  for (const nos of byInvoice.values()) {
    if (nos.length > 1) {
      out.push({ rule: 'duplicidade', severity: 'warning', entity: 'invoice', ref: nos[1]!, message: `Faturas ${nos.join(', ')} cobram o mesmo contêiner, tipo, data e dias.` });
    }
  }
  return out;
}

/** Invoice days vs the days calculated by the demurrage engine; a difference above `toleranceDays` is reported. */
export function checkInvoiceVsCalculated(
  invoices: readonly InvoiceRow[],
  containers: ReadonlyMap<string, ContainerRow>,
  now: Instant,
  toleranceDays = 1,
): RuleIssue[] {
  const out: RuleIssue[] = [];
  for (const inv of invoices) {
    const c = containers.get(inv.container_no);
    if (!c) continue;
    const dd = computeContainerDD(c, { today: now });
    const seg = c.free_mode === 'combined' ? dd.combined! : inv.kind === 'detention' ? dd.detention : dd.demurrage;
    if (!seg.started || seg.open) continue; // still running: the invoice may be partial
    const diff = inv.days - seg.excess;
    if (Math.abs(diff) > toleranceDays) {
      out.push({
        rule: 'demurrage_divergente',
        severity: 'warning',
        entity: 'invoice',
        ref: inv.invoice_no,
        message: `Fatura ${inv.invoice_no} cobra ${inv.days} dia(s) de ${inv.kind} para ${inv.container_no}; o cálculo dá ${seg.excess} (diferença de ${diff > 0 ? '+' : ''}${diff}).`,
      });
    }
  }
  return out;
}

/** Negative quantities, TEUs, free days or amounts (the database checks catch most; data may come from elsewhere). */
export function checkNegatives(input: {
  shipments: readonly (Pick<ShipmentRow, 'teus' | 'qty_ordered' | 'qty_delivered' | 'contract_transit_days'> & { booking_ref: string })[];
  containers: readonly (Pick<ContainerRow, 'free_days_demurrage' | 'free_days_detention'> & { container_no: string })[];
  invoices: readonly Pick<InvoiceRow, 'invoice_no' | 'days' | 'amount_cents'>[];
}): RuleIssue[] {
  const out: RuleIssue[] = [];
  const neg = (entity: Entity, ref: string, fields: Record<string, number | null>) => {
    const bad = Object.entries(fields).filter(([, v]) => v !== null && v < 0);
    if (bad.length) out.push({ rule: 'valor_negativo', severity: 'error', entity, ref, message: `${ref}: valor negativo em ${bad.map(([k, v]) => `${k} (${v})`).join(', ')}.` });
  };
  for (const s of input.shipments) neg('shipment', s.booking_ref, { teus: s.teus, qty_ordered: s.qty_ordered, qty_delivered: s.qty_delivered, contract_transit_days: s.contract_transit_days });
  for (const c of input.containers) neg('container', c.container_no, { free_days_demurrage: c.free_days_demurrage, free_days_detention: c.free_days_detention });
  for (const i of input.invoices) neg('invoice', i.invoice_no, { days: i.days, amount_cents: i.amount_cents });
  return out;
}

/** Sources with no successful ingestion within their SLA (see freshness.ts). */
export function checkSourcesLate(statuses: readonly { source: string; status: 'ok' | 'late' | 'never'; message: string }[]): RuleIssue[] {
  return statuses
    .filter((s) => s.status !== 'ok')
    .map((s) => ({ rule: 'fonte_atrasada', severity: 'warning' as const, entity: 'source' as const, ref: s.source, message: s.message }));
}
