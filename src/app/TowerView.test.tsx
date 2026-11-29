import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as lite3d from '@/lib/lite3d';
import type { TowerData } from '@/db/queries/tower';
import { TowerView } from './TowerView';

const kv = (value: number | null, tone: 'good' | 'warn' | 'bad' | 'ref' = 'ref', unit = 'pct', target: number | null = null) =>
  ({ value, n: value === null ? 0 : 100, target, tone, unit }) as TowerData['kpis']['otd'];

const channel = (count: number, days: number | null) => ({ count, share: count / 100, clearance_days: days, clearance_n: count });

function data(over: Partial<TowerData> = {}): TowerData {
  return {
    filters: { flow: 'all', period: 90, carrier: null },
    period: { from: '2026-08-27', to: '2026-11-24' },
    generated_at: '2026-11-24T15:00:00.000Z',
    kpis: {
      otif: kv(0.771, 'bad', 'pct', 0.95),
      otd: kv(0.804, 'bad', 'pct', 0.95),
      schedule_reliability: kv(0.862, 'good', 'pct', 0.85),
      lead_time: { ...kv(46.2, 'ref', 'days'), p90: 61 },
      clearance_time: kv(2.25, 'ref', 'days'),
      dd_cost: kv(82_340, 'ref', 'usd'),
      containers_at_risk: kv(12, 'bad', 'count'),
      stage_breakdown: kv(40, 'ref', 'days'),
      channel_mix: kv(0.8, 'ref', 'pct'),
      volume: { teus: 1366, shipments: 480 },
      dd_cost_brl: { brl_cents: 47_000_000, missing_rate: 0 },
    },
    worst_route: { port: 'CNSHA', name: 'Xangai', imports: 10, exports: 2, teus: 265, otd: 0.62, otd_n: 40, transit_days: 42, contract_days: 38, deviation_days: 4.1, transit_n: 40 },
    routes: {
      home: { locode: 'BRITJ', name: 'Itajaí', coords: [-48.66, -26.9] },
      routes: [
        { port: 'CNSHA', name: 'Xangai', country_iso3: 'CHN', coords: [121.5, 31.2], imports: 10, exports: 2, teus: 265, otd: 0.62, otd_n: 40, otd_tone: 'bad', transit_days: 42, contract_days: 38, deviation_days: 4.1, transit_n: 40, path: [[-48.66, -26.9], [18.5, -36.5], [121.5, 31.2]] },
        { port: 'NLRTM', name: 'Roterdã', country_iso3: 'NLD', coords: [4.4, 51.9], imports: 4, exports: 6, teus: 116, otd: 0.96, otd_n: 20, otd_tone: 'good', transit_days: 22.6, contract_days: 22, deviation_days: 0.6, transit_n: 20, path: [[-48.66, -26.9], [4.4, 51.9]] },
      ],
    },
    matrix: {
      months: ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'],
      carriers: ['A'],
      cells: [{ carrier_id: 'A', ym: '2026-11', usd_cents: 150_000, usd: 1500, containers: 3 }],
      other_currency_segments: 0,
      carrier_names: { A: 'Armador A' },
    },
    alerts: {
      threshold: 3,
      total: 20,
      at_risk: 5,
      items: [
        { container_no: 'YLMU1000001', shipment_id: null, carrier_id: 'A', terminal_id: 'NORTE', segment: 'demurrage', remaining: -2, at_risk: true, excess: 2, cost_cents: 30000, next_day_cents: 15000, currency: 'USD' },
        { container_no: 'YLMU1000002', shipment_id: null, carrier_id: 'B', terminal_id: 'SUL', segment: 'detention', remaining: 0, at_risk: true, excess: 0, cost_cents: 0, next_day_cents: 12000, currency: 'USD' },
      ],
    },
    stages: {
      stages: [
        { id: 'transit', label: 'Trânsito', mean: 28.5, p90: 39, n: 100, missing: 0, invalid: 0 },
        { id: 'berth_wait', label: 'Espera', mean: 1.7, p90: 2.7, n: 100, missing: 0, invalid: 0 },
      ],
      total_days: 30.2,
      missing: 0,
      channels: { verde: channel(80, 0.5), amarelo: channel(10, 2.7), vermelho: channel(8, 5.7), cinza: channel(2, null) },
      declarations: 100,
    },
    carriers: [
      { id: 'A', name: 'Armador A' },
      { id: 'B', name: 'Armador B' },
    ],
    source: 'sim',
    ...over,
  };
}

const health = { db: 'ok', sources: [{ source: 'bcb', status: 'ok', last_success: '2026-11-24T17:05:00.000Z', sla: '1 dia útil' }, { source: 'comexstat', status: 'late', last_success: '2026-09-01T10:00:00.000Z', sla: '40 dias' }] };

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.spyOn(lite3d, 'loadWorld').mockResolvedValue([]);
  fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith('/api/health')) return Response.json(health);
    if (url.startsWith('/api/torre')) return Response.json(data({ filters: { flow: 'import', period: 90, carrier: null }, kpis: { ...data().kpis, otd: kv(0.7, 'bad', 'pct', 0.95) } }));
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('TowerView', () => {
  it('título-achado com o OTIF dos KPIs, lede com a pior rota e selo "exemplo"', () => {
    render(<TowerView initial={data()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('OTIF de 77,1% e US$ 82 mil em demurrage');
    expect(screen.getByText(/Nos últimos 90 dias\. Pior rota: Xangai, com OTD de 62,0% e trânsito 4,1 dias acima do contratado\./)).toBeInTheDocument();
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(8);
    expect(document.querySelector('[data-kpi="otif"] [data-value]')).toHaveTextContent('77,1%');
    expect(document.querySelector('[data-kpi="dd_cost"]')).toHaveTextContent('≈ R$ 0,47 mi');
    expect(document.querySelector('[data-kpi="teus"]')).toHaveTextContent('1.366 TEUs');
    expect(document.querySelectorAll('[data-source="sim"]').length).toBeGreaterThan(0);
  });

  it('tabelas equivalentes ao 3D e alertas com texto do prazo', () => {
    render(<TowerView initial={data()} />);
    const routes = screen.getByRole('table', { name: /Desempenho por rota/ });
    expect(within(routes).getAllByRole('row')[1]).toHaveTextContent('Xangai (CNSHA)');
    expect(within(routes).getAllByRole('row')[1]).toHaveTextContent('42,0 / 38');
    expect(screen.getByRole('img', { name: /Rotas marítimas de Itajaí: 2 rota\(s\); maior volume Xangai com 265 TEUs/ })).toBeInTheDocument();
    const alerts = screen.getByRole('table', { name: 'Alertas de free time' });
    expect(alerts).toHaveTextContent('2 dia(s) excedido(s)');
    expect(alerts).toHaveTextContent('vence hoje');
    expect(alerts).toHaveTextContent('Terminal Norte');
    expect(screen.getByText(/Mostrando os 2 mais urgentes de 20/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Demurrage e detention por armador e mês/ })).toHaveTextContent('1,5');
  });

  it('integrações mostram o estado de /api/health', async () => {
    render(<TowerView initial={data()} />);
    await waitFor(() => expect(document.querySelectorAll('[data-integration]')).toHaveLength(5));
    expect(document.querySelector('[data-integration="bcb"]')).toHaveAttribute('data-status', 'ok');
    expect(document.querySelector('[data-integration="comexstat"]')).toHaveTextContent('atrasada');
    expect(document.querySelector('[data-integration="siscomex"]')).toHaveTextContent('desligada');
  });

  it('filtro chama /api/torre, atualiza os KPIs e a URL', async () => {
    const user = userEvent.setup();
    render(<TowerView initial={data()} />);
    await user.click(screen.getByRole('button', { name: 'Importação' }));
    await waitFor(() => expect(document.querySelector('[data-kpi="otd"] [data-value]')).toHaveTextContent('70,0%'));
    expect(fetchMock).toHaveBeenCalledWith('/api/torre?flow=import', expect.anything());
    expect(window.location.search).toBe('?flow=import');
  });

  it('erro ao atualizar mantém os números e oferece tentar de novo', async () => {
    fetchMock.mockImplementation(async (url: string) => (url.startsWith('/api/health') ? Response.json(health) : new Response(null, { status: 500 })));
    const user = userEvent.setup();
    render(<TowerView initial={data()} />);
    await user.click(screen.getByRole('button', { name: '30 dias' }));
    expect(await screen.findByText(/Não foi possível atualizar/)).toBeInTheDocument();
    expect(document.querySelector('[data-kpi="otd"] [data-value]')).toHaveTextContent('80,4%');
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('exportação: alertas vazios com explicação; desembaraço só na importação', () => {
    render(<TowerView initial={data({ filters: { flow: 'export', period: 90, carrier: null }, kpis: { ...data().kpis, clearance_time: kv(null) } })} />);
    expect(screen.getByText(/valem para a importação/)).toBeInTheDocument();
    expect(document.querySelector('[data-kpi="clearance_time"]')).toHaveTextContent('só na importação');
  });

  it('sem PTAX a nota do demurrage diz isso; sem OTIF o título usa o OTD', () => {
    render(<TowerView initial={data({ kpis: { ...data().kpis, otif: kv(null), dd_cost_brl: { brl_cents: 0, missing_rate: 3 } } })} />);
    expect(document.querySelector('[data-kpi="dd_cost"]')).toHaveTextContent('R$ — (sem PTAX)');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('OTD de 80,4%');
  });
});
