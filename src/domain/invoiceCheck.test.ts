import { describe, expect, it } from 'vitest';
import { checkInvoice } from './invoiceCheck';
import type { ContainerRow, InvoiceRow } from './types';

const box: ContainerRow = {
  discharged_at: '2026-11-01T10:00:00-03:00',
  gate_out_at: '2026-11-10T09:00:00-03:00', // D1: used 10, free 7 → excess 3
  empty_returned_at: '2026-11-25T10:00:00-03:00', // D7-like: detention used 16, free 10 → excess 6
  free_days_demurrage: 7,
  free_days_detention: 10,
  free_mode: 'separate',
  tariff_tiers: [{ from: 1, to: null, rate_cents: 10000 }],
  currency: 'USD',
};
const inv = (over: Partial<InvoiceRow>): InvoiceRow => ({ invoice_no: 'F1', container_no: 'C1', kind: 'demurrage', days: 3, amount_cents: 30000, currency: 'USD', invoice_date: '2026-11-12', status: 'aberta', ...over });
const NOW = '2026-11-28T12:00:00-03:00';

describe('checkInvoice', () => {
  it('igual ou até 1 dia de diferença não é divergente', () => {
    expect(checkInvoice(inv({ days: 3 }), box, NOW)).toEqual({ calculated: 3, diff: 0, divergent: false });
    expect(checkInvoice(inv({ days: 4 }), box, NOW)).toEqual({ calculated: 3, diff: 1, divergent: false });
  });
  it('mais de 1 dia é divergente, para mais ou para menos; detention usa o próprio segmento', () => {
    expect(checkInvoice(inv({ days: 5 }), box, NOW)).toMatchObject({ diff: 2, divergent: true });
    expect(checkInvoice(inv({ days: 1 }), box, NOW)).toMatchObject({ diff: -2, divergent: true });
    expect(checkInvoice(inv({ kind: 'detention', days: 6 }), box, NOW)).toEqual({ calculated: 6, diff: 0, divergent: false });
  });
  it('contêiner desconhecido ou segmento em aberto não é comparado', () => {
    expect(checkInvoice(inv({ days: 99 }), undefined, NOW)).toEqual({ calculated: null, diff: null, divergent: false });
    expect(checkInvoice(inv({ days: 99 }), { ...box, gate_out_at: null, empty_returned_at: null }, NOW).divergent).toBe(false);
    expect(checkInvoice(inv({ days: 5 }), box, NOW, 3).divergent).toBe(false);
  });
});
