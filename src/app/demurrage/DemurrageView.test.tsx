import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as lite3d from '@/lib/lite3d';
import type { DemurrageData } from '@/db/queries/demurrage';
import { DemurrageView } from './DemurrageView';

const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const matrix = (cents: number) => ({
  months,
  carriers: ['A', 'C'],
  cells: [
    { carrier_id: 'A', ym: '2026-11', usd_cents: cents, usd: cents / 100, containers: 2 },
    { carrier_id: 'C', ym: '2026-10', usd_cents: cents * 2, usd: (cents * 2) / 100, containers: 3 },
  ],
  other_currency_segments: 0,
  carrier_names: { A: 'Armador A', C: 'Armador C' },
});
const tiers = [{ from: 1, to: null, rate_cents: 10_000 }];

function data(): DemurrageData {
  return {
    filters: { period: 90, carrier: null },
    period: { from: '2026-08-27', to: '2026-11-24' },
    now: '2026-11-24T15:00:00.000Z',
    kpis: {
      dd_cost: 82_340,
      dd_cost_brl: { brl_cents: 47_000_000, missing_rate: 0 },
      other_currencies: false,
      dd_days: 640,
      dd_incidence: 0.31,
      dd_cost_per_teu: 120,
      free_time_usage: 0.86,
      containers_at_risk: 11,
      open_containers: 40,
    },
    top_carrier: { id: 'C', share: 0.31 },
    bars: { demurrage: matrix(10_000), detention: matrix(30_000), total: matrix(50_000) },
    alerts: [
      { container_no: 'YLMU1000001', shipment_id: 'S1', booking_ref: 'SIM-00001', carrier_id: 'C', terminal_id: 'NORTE', segment: 'demurrage', remaining: -2, at_risk: true, excess: 2, cost_cents: 30000, next_day_cents: 15000, currency: 'USD' },
    ],
    alerts_total: 1,
    invoices: [
      { invoice_no: 'SIM-INV-000001', container_no: 'YLMU1', kind: 'demurrage', days: 5, amount_cents: 50000, currency: 'USD', invoice_date: '2026-11-10', status: 'contestada', carrier_id: 'C', calculated: 3, diff: 2, divergent: true },
      { invoice_no: 'SIM-INV-000002', container_no: 'YLMU2', kind: 'detention', days: 4, amount_cents: 40000, currency: 'USD', invoice_date: '2026-11-11', status: 'paga', carrier_id: 'A', calculated: 4, diff: 0, divergent: false },
    ],
    sim: {
      containers: [
        // used 15 days of demurrage with 7 free → 8 excess (US$ 800)
        { container_no: 'C1', carrier_id: 'C', discharged_at: '2026-11-01T10:00:00-03:00', gate_out_at: '2026-11-15T10:00:00-03:00', empty_returned_at: '2026-11-16T10:00:00-03:00', free_days_demurrage: 7, free_days_detention: 7, free_mode: 'separate', tariff_tiers: tiers, currency: 'USD' },
      ],
    },
    carriers: [
      { id: 'A', name: 'Armador A', free_days_demurrage: 10, free_days_detention: 10 },
      { id: 'C', name: 'Armador C', free_days_demurrage: 7, free_days_detention: 7 },
    ],
    source: 'sim',
  };
}

beforeEach(() => {
  vi.spyOn(lite3d, 'loadWorld').mockResolvedValue([]);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(data())));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('DemurrageView', () => {
  it('título com o custo e o armador que concentra; 6 KPIs', () => {
    render(<DemurrageView initial={data()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('US$ 82 mil em demurrage em 90 dias; Armador C concentra 31%');
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(6);
    expect(document.querySelector('[data-kpi="dd_cost"]')).toHaveTextContent('≈ R$ 0,47 mi');
  });

  it('alternar Detention muda as barras e o total, sem nova consulta', async () => {
    const user = userEvent.setup();
    render(<DemurrageView initial={data()} />);
    const bars = screen.getByTestId('dd-bars');
    expect(bars).toHaveAttribute('data-total', '1500');
    await user.click(within(screen.getByRole('group', { name: 'Segmento' })).getByRole('button', { name: 'Detention' }));
    expect(bars).toHaveAttribute('data-kind', 'detention');
    expect(bars).toHaveAttribute('data-total', '900');
    expect(screen.getByRole('img', { name: /^Detention por armador e mês/ })).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('fatura divergente destacada; alerta com embarque e semáforo', () => {
    render(<DemurrageView initial={data()} />);
    const rows = document.querySelectorAll('tr[data-divergent]');
    expect([...rows].map((r) => r.getAttribute('data-divergent'))).toEqual(['true', 'false']);
    expect(rows[0]).toHaveTextContent('+2 d · divergente');
    expect(rows[0]).toHaveTextContent('contestada');
    const alerts = screen.getByRole('table', { name: /^Alertas de free time/ });
    expect(alerts).toHaveTextContent('SIM-00001');
    expect(alerts).toHaveTextContent('2 dia(s) excedido(s)');
  });

  it('simulador: com o contrato reproduz o custo; mais dias economizam; valor inválido avisa', async () => {
    const user = userEvent.setup();
    render(<DemurrageView initial={data()} />);
    const result = () => screen.getByTestId('sim-result');
    // first carrier (A) has no container in the period: same cost
    await user.selectOptions(screen.getByRole('combobox', { name: 'Armador do simulador' }), 'C');
    expect(result()).toHaveTextContent('Custo atual (US$)US$ 800');
    expect(result()).toHaveTextContent('Com o free time simuladoUS$ 800');
    const dem = screen.getByLabelText('Free time de demurrage (dias)');
    await user.clear(dem);
    await user.type(dem, '12');
    expect(result()).toHaveTextContent('Com o free time simuladoUS$ 300');
    expect(result()).toHaveTextContent('EconomiaUS$ 500');
    await user.clear(dem);
    await user.type(dem, 'x');
    expect(screen.getByRole('alert')).toHaveTextContent('Informe dias inteiros de 0 a 60.');
  });

  it('baixar alertas aponta para o CSV do servidor', async () => {
    const user = userEvent.setup();
    const clicked: string[] = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      clicked.push(this.getAttribute('href') ?? '');
    };
    try {
      render(<DemurrageView initial={data()} />);
      await user.click(screen.getByRole('button', { name: /Baixar alertas/ }));
      expect(clicked).toEqual(['/api/demurrage/alerts.csv']);
    } finally {
      HTMLAnchorElement.prototype.click = orig;
    }
  });
});
