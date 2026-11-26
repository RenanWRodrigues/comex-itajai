import { describe, expect, expectTypeOf, it } from 'vitest';
import fc from 'fast-check';
import type { z } from 'zod';
import {
  comexSchema,
  containerSchema,
  declarationSchema,
  invoiceSchema,
  kpiOptsSchema,
  portCallSchema,
  shipmentSchema,
  tariffTiersSchema,
} from './schemas';
import { comexArb, containerArb, declarationArb, portCallArb, shipmentArb } from './testing/arbitraries';
import { container, decl, ship } from './testing/builders';
import type { ComexRow, ContainerRow, DeclarationRow, InvoiceRow, KpiOpts, PortCallRow, ShipmentRow } from './types';

const messages = (r: { success: boolean; error?: z.ZodError }) => r.error?.issues.map((i) => i.message) ?? [];

describe('schemas equivalentes aos tipos', () => {
  it('a saída de cada schema é exatamente o tipo do domínio', () => {
    expectTypeOf<z.output<typeof shipmentSchema>>().toEqualTypeOf<ShipmentRow>();
    expectTypeOf<z.output<typeof containerSchema>>().toEqualTypeOf<ContainerRow>();
    expectTypeOf<z.output<typeof declarationSchema>>().toEqualTypeOf<DeclarationRow>();
    expectTypeOf<z.output<typeof invoiceSchema>>().toEqualTypeOf<InvoiceRow>();
    expectTypeOf<z.output<typeof comexSchema>>().toEqualTypeOf<ComexRow>();
    expectTypeOf<z.output<typeof portCallSchema>>().toEqualTypeOf<PortCallRow>();
    expectTypeOf<z.output<typeof kpiOptsSchema>>().toEqualTypeOf<KpiOpts>();
  });

  it('aceita as linhas coerentes dos geradores', () => {
    fc.assert(fc.property(shipmentArb(), (r) => shipmentSchema.safeParse(r).success));
    fc.assert(fc.property(containerArb(), (r) => containerSchema.safeParse(r).success));
    fc.assert(fc.property(declarationArb(), (r) => declarationSchema.safeParse(r).success));
    fc.assert(fc.property(comexArb(), (r) => comexSchema.safeParse(r).success));
    fc.assert(fc.property(portCallArb(), (r) => portCallSchema.safeParse(r).success));
  });
});

describe('shipmentSchema', () => {
  it('aponta ATA anterior ao ATD em pt-BR', () => {
    const r = shipmentSchema.safeParse(ship({ atd: '2026-11-10T08:00:00-03:00', ata: '2026-11-01T08:00:00-03:00' }));
    expect(r.success).toBe(false);
    expect(messages(r)).toContain('ATA anterior ao ATD');
    expect(r.error!.issues[0]!.path).toEqual(['ata']);
  });
  it('compara instantes, não textos (fusos diferentes)', () => {
    // 10:00Z = 07:00 local: same moment order even though the strings sort the other way.
    const r = shipmentSchema.safeParse(ship({ atd: '2026-11-10T06:00:00-03:00', ata: '2026-11-10T10:00:00Z' }));
    expect(r.success).toBe(true);
  });
  it('aponta entrega anterior à chegada e ao embarque', () => {
    const r = shipmentSchema.safeParse(
      ship({ atd: '2026-11-01T08:00:00-03:00', ata: '2026-11-20T08:00:00-03:00', delivered_at: '2026-10-30T08:00:00-03:00' }),
    );
    expect(messages(r)).toEqual(expect.arrayContaining(['entrega anterior à ATA', 'entrega anterior ao ATD']));
  });
  it('exige instante com fuso e data local aaaa-mm-dd', () => {
    expect(messages(shipmentSchema.safeParse(ship({ atd: '2026-11-10 08:00' })))[0]).toMatch(/com fuso/);
    expect(messages(shipmentSchema.safeParse(ship({ promised_date: '10/11/2026' })))[0]).toMatch(/aaaa-mm-dd/);
    expect(messages(shipmentSchema.safeParse(ship({ origin_locode: 'SHA' })))[0]).toMatch(/5 caracteres/);
    expect(messages(shipmentSchema.safeParse({ ...ship(), flow: 'transit' }))[0]).toMatch(/import ou export/);
  });
});

describe('containerSchema e tarifas', () => {
  it('valida a ordem descarga → saída → devolução', () => {
    expect(messages(containerSchema.safeParse(container({ gate_out_at: '2026-11-02T08:00:00-03:00' })))).toContain(
      'saída do terminal sem data de descarga',
    );
    expect(
      messages(
        containerSchema.safeParse(
          container({ discharged_at: '2026-11-05T08:00:00-03:00', gate_out_at: '2026-11-02T08:00:00-03:00' }),
        ),
      ),
    ).toContain('saída do terminal anterior à descarga');
    expect(
      messages(
        containerSchema.safeParse(
          container({ discharged_at: '2026-11-01T08:00:00-03:00', empty_returned_at: '2026-11-02T08:00:00-03:00' }),
        ),
      ),
    ).toContain('devolução do vazio sem saída do terminal');
    expect(
      messages(
        containerSchema.safeParse(
          container({
            discharged_at: '2026-11-01T08:00:00-03:00',
            gate_out_at: '2026-11-05T08:00:00-03:00',
            empty_returned_at: '2026-11-04T08:00:00-03:00',
          }),
        ),
      ),
    ).toContain('devolução do vazio anterior à saída');
  });
  it('recusa faixas com buraco e aceita as do modelo de CSV', () => {
    const gap = tariffTiersSchema.safeParse([
      { from: 1, to: 5, rate_cents: 12000 },
      { from: 7, to: null, rate_cents: 18000 },
    ]);
    expect(messages(gap)[0]).toMatch(/faixas de tarifa inválidas: .*dia 6/);
    expect(
      tariffTiersSchema.safeParse([
        { from: 1, to: 5, rate_cents: 12000 },
        { from: 6, to: null, rate_cents: 18000 },
      ]).success,
    ).toBe(true);
    expect(containerSchema.safeParse(container({ free_days_demurrage: -1 })).success).toBe(false);
    expect(messages(containerSchema.safeParse({ ...container(), type: '30XX' }))[0]).toMatch(/tipo de contêiner/);
  });
});

describe('declaração, fatura, Comex Stat, escala e opções', () => {
  it('declaração: parametrização e liberação depois do registro', () => {
    const reg = '2026-11-03T09:00:00-03:00';
    const before = '2026-11-02T09:00:00-03:00';
    expect(messages(declarationSchema.safeParse(decl({ registered_at: reg, channel: 'verde', channel_at: before })))).toContain(
      'parametrização anterior ao registro',
    );
    expect(messages(declarationSchema.safeParse(decl({ registered_at: reg, released_at: before })))).toContain(
      'liberação anterior ao registro',
    );
    expect(messages(declarationSchema.safeParse({ ...decl(), channel: 'azul' }))[0]).toBe('canal inválido');
  });
  it('fatura em centavos inteiros com status em pt-BR', () => {
    const ok = {
      invoice_no: 'INV-1',
      container_no: 'YLMU1234565',
      kind: 'demurrage',
      days: 3,
      amount_cents: 42000,
      currency: 'USD',
      invoice_date: '2026-11-24',
      status: 'aberta',
    };
    expect(invoiceSchema.safeParse(ok).success).toBe(true);
    expect(invoiceSchema.safeParse({ ...ok, amount_cents: 420.5 }).success).toBe(false);
    expect(messages(invoiceSchema.safeParse({ ...ok, status: 'pending' }))[0]).toMatch(/aberta, paga ou contestada/);
    expect(messages(invoiceSchema.safeParse({ ...ok, currency: 'GBP' }))[0]).toMatch(/USD, BRL ou EUR/);
  });
  it('Comex Stat: mês aaaa-mm', () => {
    expect(messages(comexSchema.safeParse({ year_month: '2026-13', flow: 'import', fob_usd: 1, kg: 1 }))[0]).toMatch(/aaaa-mm/);
  });
  it('escala: atracação depois da chegada e desatracação depois da atracação', () => {
    expect(
      messages(portCallSchema.safeParse({ arrived_at: '2026-11-05T08:00:00-03:00', berthed_at: '2026-11-04T08:00:00-03:00' })),
    ).toContain('atracação anterior à chegada');
    expect(
      messages(
        portCallSchema.safeParse({
          arrived_at: '2026-11-03T08:00:00-03:00',
          berthed_at: '2026-11-04T08:00:00-03:00',
          unberthed_at: '2026-11-04T06:00:00-03:00',
        }),
      ),
    ).toContain('desatracação anterior à atracação');
  });
  it('opções de KPI: período em ordem', () => {
    expect(kpiOptsSchema.safeParse({ from: '2026-11-01', to: '2026-11-30', threshold: 3 }).success).toBe(true);
    expect(messages(kpiOptsSchema.safeParse({ from: '2026-12-01', to: '2026-11-30' }))).toContain(
      'período inválido: início depois do fim',
    );
  });
});
