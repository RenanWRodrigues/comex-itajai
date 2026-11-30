import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as lite3d from '@/lib/lite3d';
import type { RotasData } from '@/db/queries/rotas';
import { RotasView } from './RotasView';

const route = (port: string, name: string, teus: number, otd: number) => ({
  port,
  name,
  country_iso3: null,
  coords: [0, 0] as [number, number],
  imports: 5,
  exports: 1,
  teus,
  otd,
  otd_n: 10,
  otd_tone: otd >= 0.95 ? ('good' as const) : ('bad' as const),
  transit_days: 30,
  contract_days: 28,
  deviation_days: 2,
  transit_n: 10,
  path: [
    [0, 0],
    [1, 1],
  ] as [number, number][],
});

function data(over: Partial<RotasData> = {}): RotasData {
  return {
    filters: { flow: 'all', period: 90, carrier: null, port: null },
    period: { from: '2026-08-27', to: '2026-11-24' },
    kpis: {
      schedule_reliability: { value: 0.797, n: 479, tone: 'warn' },
      transit_deviation: { value: 1.1, p90: 4.8, n: 470 },
      rollover_rate: { value: 0.044, n: 482, tone: 'good' },
      volume: { teus: 1147, shipments: 483 },
    },
    routes: { home: { locode: 'BRITJ', name: 'Itajaí', coords: [-48.66, -26.9] }, routes: [route('CNSHA', 'Xangai', 265, 0.88), route('NLRTM', 'Roterdã', 116, 0.96)] },
    matrix: [{ carrier: 'A', port: 'CNSHA', otd: 0.85, n: 27 }],
    ranking: [{ carrier: 'A', reliability: 0.897, calls: 107, otd: 0.85, otd_n: 100, teus: 272 }],
    histogram: [
      { from: -1, to: 0, count: 229 },
      { from: 0, to: 1, count: 153 },
    ],
    late: [{ vessel_voyage: null, booking_ref: 'SIM-00001', carrier: 'A', port: 'CNSHA', eta_initial: '2026-11-01T10:00:00.000Z', ata: '2026-11-12T10:00:00.000Z', delay_hours: 264, bookings: 1 }],
    late_total: 1,
    carriers: [{ id: 'A', name: 'Armador A' }],
    source: 'sim',
    ...over,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.spyOn(lite3d, 'loadWorld').mockResolvedValue([]);
  fetchMock = vi.fn(async () => Response.json(data({ filters: { flow: 'all', period: 90, carrier: null, port: 'CNSHA' } })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('RotasView', () => {
  it('título com a pontualidade, 4 KPIs, botões espelhando as colunas e tabelas', () => {
    render(<RotasView initial={data()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Pontualidade dos armadores de 79,7%');
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Filtrar por Xangai' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('table', { name: /^Navios atrasados/ })).toHaveTextContent('booking SIM-00001');
    expect(screen.getByRole('table', { name: 'OTD por armador e rota' })).toHaveTextContent('85% · 27');
    expect(screen.getByRole('img', { name: /^Distribuição do desvio de trânsito: -1 a 0 dia\(s\) 229/ })).toBeInTheDocument();
  });

  it('filtrar por porto chama /api/rotas, marca o botão e oferece limpar', async () => {
    const user = userEvent.setup();
    render(<RotasView initial={data()} />);
    await user.click(screen.getByRole('button', { name: 'Filtrar por Xangai' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/rotas?port=CNSHA', expect.anything());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Filtrar por Xangai' })).toHaveAttribute('aria-pressed', 'true'));
    expect(window.location.search).toBe('?port=CNSHA');
    expect(screen.getByRole('button', { name: /Porto: Xangai · limpar/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('em Xangai');
  });

  it('o botão do porto segue o filtro escolhido na hora, sem esperar a API (e o segundo clique desmarca)', async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {})); // API lenta: nunca responde
    const user = userEvent.setup();
    render(<RotasView initial={data()} />);
    const xangai = screen.getByRole('button', { name: 'Filtrar por Xangai' });
    await user.click(xangai);
    expect(xangai).toHaveAttribute('aria-pressed', 'true');
    await user.click(xangai);
    expect(xangai).toHaveAttribute('aria-pressed', 'false');
    expect(fetchMock).toHaveBeenLastCalledWith('/api/rotas', expect.anything());
    expect(window.location.search).toBe('');
  });

  it('limpar desmarca o botão do porto mesmo se a API falhar', async () => {
    window.history.replaceState(null, '', '/rotas?port=CNSHA');
    fetchMock.mockResolvedValue(new Response('erro', { status: 500 }));
    const user = userEvent.setup();
    render(<RotasView initial={data({ filters: { flow: 'all', period: 90, carrier: null, port: 'CNSHA' } })} />);
    expect(screen.getByRole('button', { name: 'Filtrar por Xangai' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /Porto: Xangai · limpar/ }));
    expect(screen.getByRole('button', { name: 'Filtrar por Xangai' })).toHaveAttribute('aria-pressed', 'false');
    expect(window.location.search).toBe('');
  });
});
