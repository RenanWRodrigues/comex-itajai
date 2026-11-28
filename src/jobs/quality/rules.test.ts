import { describe, expect, it } from 'vitest';
import { computeContainerDD } from '@/domain/demurrage';
import type { ContainerRow, InvoiceRow } from '@/domain/types';
import { checkDuplicates, checkInvoiceVsCalculated, checkNegatives, checkOrphanContainers, checkSourcesLate, checkTemporalOrder } from './rules';

describe('regras de qualidade', () => {
  it('aponta gate-out antes da descarga', () => {
    const issues = checkTemporalOrder([{ container_no: 'X', discharged_at: '2026-11-10T10:00:00-03:00', gate_out_at: '2026-11-09T10:00:00-03:00' } as never]);
    expect(issues[0]).toMatchObject({ rule: 'temporal_order', severity: 'error', ref: 'X' });
  });
  it('aponta ATA antes do ATD e aceita ordem correta', () => {
    expect(checkTemporalOrder([{ booking_ref: 'B1', atd: '2026-11-10T10:00:00Z', ata: '2026-11-01T10:00:00Z', delivered_at: null }])[0]).toMatchObject({ entity: 'shipment', ref: 'B1' });
    expect(checkTemporalOrder([{ booking_ref: 'B2', atd: '2026-11-01T10:00:00Z', ata: '2026-11-10T10:00:00Z', delivered_at: null }])).toEqual([]);
  });
  it('contêiner sem embarque e valores negativos', () => {
    expect(checkOrphanContainers([{ container_no: 'C', shipment_id: null, discharged_at: null, gate_out_at: null, empty_returned_at: null }])).toHaveLength(1);
    expect(checkNegatives({ shipments: [], containers: [{ container_no: 'C', free_days_demurrage: -1, free_days_detention: 3 }], invoices: [] })[0]).toMatchObject({ rule: 'valor_negativo', severity: 'error' });
  });
});

describe('duplicidade, demurrage divergente e fonte atrasada', () => {
  const inv = (over: Partial<InvoiceRow>): InvoiceRow => ({ invoice_no: 'F1', container_no: 'C1', kind: 'demurrage', days: 3, amount_cents: 30000, currency: 'USD', invoice_date: '2026-11-10', status: 'aberta', ...over });
  const box: ContainerRow = {
    container_no: 'C1',
    discharged_at: '2026-11-01T10:00:00-03:00',
    gate_out_at: '2026-11-12T10:00:00-03:00',
    empty_returned_at: '2026-11-14T10:00:00-03:00',
    free_days_demurrage: 5,
    free_days_detention: 5,
    free_mode: 'separate',
    tariff_tiers: [{ from: 1, to: null, rate_cents: 10000 }],
    currency: 'USD',
  } as ContainerRow;
  const now = '2026-11-28T12:00:00-03:00';
  const calculated = computeContainerDD(box, { today: now }).demurrage.excess;

  it('reservas que só diferem por espaço/caixa e faturas repetidas com números diferentes', () => {
    const issues = checkDuplicates({
      shipments: [{ booking_ref: 'BK 123' }, { booking_ref: 'bk123' }, { booking_ref: 'BK999' }],
      invoices: [inv({ invoice_no: 'F1' }), inv({ invoice_no: 'F2' }), inv({ invoice_no: 'F3', days: 4 })],
    });
    expect(issues).toHaveLength(2);
    expect(issues[0]).toMatchObject({ rule: 'duplicidade', entity: 'shipment', ref: 'bk123' });
    expect(issues[1]).toMatchObject({ rule: 'duplicidade', entity: 'invoice', ref: 'F2' });
    expect(checkDuplicates({ shipments: [{ booking_ref: 'A' }], invoices: [inv({})] })).toEqual([]);
  });

  it('fatura com mais de 1 dia de diferença do cálculo; 1 dia de tolerância passa', () => {
    const byNo = new Map([['C1', box]]);
    expect(checkInvoiceVsCalculated([inv({ days: calculated })], byNo, now)).toEqual([]);
    expect(checkInvoiceVsCalculated([inv({ days: calculated + 1 })], byNo, now)).toEqual([]);
    const [issue] = checkInvoiceVsCalculated([inv({ invoice_no: 'F9', days: calculated + 2 })], byNo, now);
    expect(issue).toMatchObject({ rule: 'demurrage_divergente', severity: 'warning', entity: 'invoice', ref: 'F9' });
    expect(issue!.message).toContain('+2');
  });

  it('ignora fatura de contêiner desconhecido e de período ainda aberto', () => {
    const open = { ...box, gate_out_at: null, empty_returned_at: null } as ContainerRow;
    expect(checkInvoiceVsCalculated([inv({ container_no: 'ZZ', days: 99 })], new Map([['C1', box]]), now)).toEqual([]);
    expect(checkInvoiceVsCalculated([inv({ days: 99 })], new Map([['C1', open]]), now)).toEqual([]);
  });

  it('fonte atrasada ou nunca ingerida vira aviso; em dia não', () => {
    const issues = checkSourcesLate([
      { source: 'bcb', status: 'ok', message: 'em dia' },
      { source: 'comexstat', status: 'late', message: 'atrasada' },
      { source: 'csv', status: 'never', message: 'nunca' },
    ]);
    expect(issues.map((i) => [i.ref, i.severity])).toEqual([
      ['comexstat', 'warning'],
      ['csv', 'warning'],
    ]);
  });

  it('valores negativos em embarque e fatura; zero e nulo passam', () => {
    const issues = checkNegatives({
      shipments: [
        { booking_ref: 'B1', teus: -2, qty_ordered: 0, qty_delivered: null, contract_transit_days: 30 },
        { booking_ref: 'B2', teus: 2, qty_ordered: 10, qty_delivered: 10, contract_transit_days: 30 },
      ],
      containers: [],
      invoices: [{ invoice_no: 'F1', days: 2, amount_cents: -100 }],
    });
    expect(issues.map((i) => i.ref)).toEqual(['B1', 'F1']);
    expect(issues[0]!.message).toContain('teus (-2)');
  });
});
