import { describe, expect, it } from 'vitest';
import { validateContainersCsv, validateEventsCsv, validateInvoicesCsv, validateShipmentsCsv } from './validate';

it('aponta linha e motivo em pt-BR', async () => {
  const csv = 'booking_ref;flow;carrier_id;origin_locode;dest_locode;atd;ata\nBK1;import;A;CNSHA;BRITJ;10/11/2026 08:00;01/11/2026 08:00\n';
  const r = await validateShipmentsCsv(csv);
  expect(r.errors[0]).toMatchObject({ line: 2, message: expect.stringMatching(/ATA anterior ao ATD/) });
});

it('neutraliza fórmulas', async () => {
  const r = await validateShipmentsCsv('booking_ref;flow\n=HYPERLINK("x");import\n');
  expect(r.rows[0]?.booking_ref ?? r.errors[0]?.value).not.toMatch(/^=/);
});

it('aceita decimal com vírgula e data brasileira', async () => {
  const csv = 'booking_ref;flow;origin_locode;dest_locode;atd;teus\nBK9;import;CNSHA;BRITJ;24/11/2026 14:30;2,5\n';
  const r = await validateShipmentsCsv(csv);
  expect(r.errors).toEqual([]);
  expect(r.valid[0]!.item).toMatchObject({ teus: 2.5, atd: '2026-11-24T17:30:00.000Z' });
});

describe('demais tipos', () => {
  it('cada tipo usa as suas colunas', async () => {
    expect((await validateContainersCsv('container_no\n')).errors[0]!.message).toMatch(/coluna obrigatória ausente: booking_ref/);
    expect((await validateEventsCsv('booking_ref;event;occurred_at\nBK;berthed;11/11/2026 10:00\n')).valid).toHaveLength(1);
    expect((await validateInvoicesCsv('invoice_no\n')).errors[0]!.message).toMatch(/container_no/);
  });
});
