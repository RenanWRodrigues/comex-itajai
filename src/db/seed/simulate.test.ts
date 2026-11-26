import { describe, expect, it } from 'vitest';
import { computeContainerDD, tieredCost } from '@/domain/demurrage';
import { isValidContainer } from '@/domain/iso6346';
import { computeKpi } from '@/domain/kpis/registry';
import { containerSchema, declarationSchema, invoiceSchema, shipmentSchema } from '@/domain/schemas';
import { simulate } from './simulate';

describe('simulação', () => {
  const a = simulate({ seed: 20261124, today: '2026-11-24' });
  it('é determinística', () => expect(simulate({ seed: 20261124, today: '2026-11-24' })).toEqual(a));
  it('respeita a ordem temporal de cada embarque', () => {
    for (const s of a.shipments) {
      if (s.atd && s.ata) expect(new Date(s.ata) > new Date(s.atd)).toBe(true);
      if (s.ata && s.delivered_at) expect(new Date(s.delivered_at) > new Date(s.ata)).toBe(true);
    }
  });
  it('usa só nomes genéricos de armadores e terminais', () => {
    expect(new Set(a.shipments.map((s) => s.carrier_id))).toEqual(new Set(['A', 'B', 'C', 'D', 'E', 'F']));
    expect(new Set(a.shipments.map((s) => s.terminal_id))).toEqual(new Set(['NORTE', 'SUL']));
  });
  it('gera canal verde em ~85% das declarações de importação', () => {
    const imp = a.declarations.filter((d) => d.kind === 'DUIMP');
    const verde = imp.filter((d) => d.channel === 'verde').length / imp.length;
    expect(verde).toBeGreaterThan(0.78);
    expect(verde).toBeLessThan(0.9);
  });
});

describe('coerência dos dados simulados', () => {
  const today = '2026-11-24';
  const now = Date.parse('2026-11-24T12:00:00-03:00');
  const a = simulate({ today });
  const stamps = <T extends object>(r: T, skip: string[] = []) =>
    Object.entries(r)
      .filter(([k]) => !skip.includes(k))
      .map(([, v]) => v)
      .filter((v): v is string => typeof v === 'string' && /T\d\d:/.test(v));

  it('gera 1.100 embarques com ids, reservas e contêineres únicos', () => {
    expect(a.shipments).toHaveLength(1100);
    expect(new Set(a.shipments.map((s) => s.id)).size).toBe(1100);
    expect(new Set(a.shipments.map((s) => s.booking_ref)).size).toBe(1100);
    expect(new Set(a.containers.map((c) => c.container_no)).size).toBe(a.containers.length);
    expect(a.containers.every((c) => isValidContainer(c.container_no))).toBe(true);
  });

  it('é toda marcada como simulada', () => {
    for (const list of [a.shipments, a.containers, a.declarations, a.events, a.invoices]) {
      expect(list.every((r) => r.source === 'sim')).toBe(true);
    }
  });

  it('nenhum fato está no futuro (só o ETA, que é previsão)', () => {
    for (const s of a.shipments) {
      for (const t of stamps(s, ['eta_initial'])) expect(Date.parse(t)).toBeLessThanOrEqual(now);
    }
    for (const r of [...a.containers, ...a.declarations, ...a.events]) {
      for (const t of stamps(r)) expect(Date.parse(t)).toBeLessThanOrEqual(now);
    }
  });

  it('passa nos schemas de entrada (mesmas regras do upload de CSV)', () => {
    for (const s of a.shipments) expect(shipmentSchema.safeParse(s).success, s.booking_ref).toBe(true);
    for (const c of a.containers) expect(containerSchema.safeParse(c).success, c.container_no).toBe(true);
    for (const d of a.declarations) expect(declarationSchema.safeParse(d).success, d.number).toBe(true);
    for (const i of a.invoices) expect(invoiceSchema.safeParse(i).success, i.invoice_no).toBe(true);
  });

  it('tem embarques em trânsito e contêineres ainda no terminal', () => {
    expect(a.shipments.some((s) => s.atd && !s.ata)).toBe(true);
    expect(a.containers.some((c) => c.discharged_at && !c.gate_out_at)).toBe(true);
  });

  it('só a importação tem contêineres; a TEU dos contêineres bate com a do embarque', () => {
    const byShipment = new Map(a.shipments.map((s) => [s.id, s]));
    const teu = new Map<string, number>();
    for (const c of a.containers) {
      expect(byShipment.get(c.shipment_id)!.flow).toBe('import');
      teu.set(c.shipment_id, (teu.get(c.shipment_id) ?? 0) + (c.type.startsWith('4') ? 2 : 1));
    }
    for (const [id, n] of teu) expect(n).toBe(byShipment.get(id)!.teus);
  });

  it('faturas cobram os dias excedentes calculados (≈10% com um dia a mais, para divergência)', () => {
    const containers = new Map(a.containers.map((c) => [c.container_no, c]));
    let divergent = 0;
    for (const inv of a.invoices) {
      const c = containers.get(inv.container_no)!;
      const dd = computeContainerDD(c, { today: '2026-11-24T12:00:00-03:00' });
      const seg = inv.kind === 'detention' ? dd.detention : dd.demurrage;
      expect(inv.days - seg.excess).toBeGreaterThanOrEqual(0);
      expect(inv.days - seg.excess).toBeLessThanOrEqual(1);
      expect(inv.amount_cents).toBe(tieredCost(inv.days, c.tariff_tiers));
      if (inv.days !== seg.excess) divergent++;
    }
    expect(a.invoices.length).toBeGreaterThan(50);
    expect(divergent / a.invoices.length).toBeGreaterThan(0.03);
    expect(divergent / a.invoices.length).toBeLessThan(0.2);
  });

  it('reproduz a ordem de grandeza do protótipo nos últimos 90 dias', () => {
    const inputs = { shipments: a.shipments, containers: a.containers, declarations: a.declarations };
    const opts = { from: '2026-08-27', to: today, today: '2026-11-24T12:00:00-03:00' };
    const v = (id: Parameters<typeof computeKpi>[0]) => computeKpi(id, inputs, opts).value!;
    expect(v('otif')).toBeGreaterThan(0.72);
    expect(v('otif')).toBeLessThan(0.82);
    expect(v('otd')).toBeGreaterThan(0.75);
    expect(v('otd')).toBeLessThan(0.85);
    expect(v('schedule_reliability')).toBeGreaterThan(0.7);
    expect(v('rollover_rate')).toBeLessThan(0.08);
    expect(v('dd_cost')).toBeGreaterThan(20_000);
    expect(v('dd_cost')).toBeLessThan(200_000);
    expect(v('containers_at_risk')).toBeGreaterThan(0);
  });

  it('outra semente muda os dados', () => {
    expect(simulate({ seed: 1, today, count: 20 }).shipments).not.toEqual(simulate({ seed: 2, today, count: 20 }).shipments);
  });
});
