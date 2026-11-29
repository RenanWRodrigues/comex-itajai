/**
 * Invoiced × calculated D&D days (pure). Shared by the data-quality job (jobs/quality) and the /demurrage page:
 * an invoice whose days differ from the demurrage engine by more than `toleranceDays` (default 1) is divergent.
 * A segment still running (no end event) is not compared — the invoice may be partial.
 */
import { computeContainerDD } from './demurrage';
import type { ContainerRow, Instant, InvoiceRow } from './types';

export const DIVERGENCE_TOLERANCE_DAYS = 1;

export type InvoiceCheck = {
  /** Excess days the engine calculates for the invoiced segment; null = container unknown or segment still open. */
  calculated: number | null;
  /** invoiced − calculated (positive = charged more than calculated). */
  diff: number | null;
  divergent: boolean;
};

export function checkInvoice(inv: InvoiceRow, container: ContainerRow | undefined, now: Instant, toleranceDays = DIVERGENCE_TOLERANCE_DAYS): InvoiceCheck {
  if (!container) return { calculated: null, diff: null, divergent: false };
  const dd = computeContainerDD(container, { today: now });
  const seg = container.free_mode === 'combined' ? dd.combined! : inv.kind === 'detention' ? dd.detention : dd.demurrage;
  if (!seg.started || seg.open) return { calculated: null, diff: null, divergent: false };
  const diff = inv.days - seg.excess;
  return { calculated: seg.excess, diff, divergent: Math.abs(diff) > toleranceDays };
}
