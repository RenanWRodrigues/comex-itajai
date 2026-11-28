import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PortoData } from '@/db/queries/porto';
import { PortoView } from './PortoView';

const months = ['2026-09', '2026-10', '2026-11'];
const cells = (ports: string[], wait: (p: string, i: number) => number | null) =>
  ports.flatMap((port) => months.map((ym, i) => ({ port, ym, calls: wait(port, i) === null ? 0 : 3, wait_hours: wait(port, i), stay_hours: wait(port, i) === null ? null : 20, tonnes: wait(port, i) === null ? 0 : 5000 })));

function data(over: Partial<PortoData> = {}): PortoData {
  return {
    filters: { months: 12, compare: ['BRNVT'] },
    period: { from: '2026-09-01', to: '2026-11-24' },
    ports: [
      { locode: 'BRITJ', name: 'Itajaí' },
      { locode: 'BRNVT', name: 'Navegantes' },
    ],
    months,
    cells: cells(['BRITJ', 'BRNVT'], (p, i) => (p === 'BRITJ' ? [10, 12, 18][i]! : 8)),
    summary: { calls: 18, wait_hours: 12.5, wait_p90_hours: 20, stay_hours: 20, tonnes: 90000, complex_share: 0.55 },
    ranking: [
      { port: 'BRITJ', name: 'Itajaí', calls: 9, tonnes: 45000, wait_hours: 13, share: 0.3 },
      { port: 'BRPNG', name: 'Paranaguá', calls: 12, tonnes: 70000, wait_hours: 24, share: 0.45 },
    ],
    headline: { title: 'Espera média para atracar em Itajaí subiu para 18 h em novembro', highlight: '18 h' },
    total_calls: 40,
    ...over,
  };
}

const empty = () =>
  data({ cells: cells(['BRITJ', 'BRNVT'], () => null), summary: { calls: 0, wait_hours: null, wait_p90_hours: null, stay_hours: null, tonnes: 0, complex_share: null }, ranking: [], headline: null, total_calls: 0 });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () =>
    Response.json(
      data({
        filters: { months: 12, compare: ['BRNVT', 'BRPNG'] },
        ports: [
          { locode: 'BRITJ', name: 'Itajaí' },
          { locode: 'BRNVT', name: 'Navegantes' },
          { locode: 'BRPNG', name: 'Paranaguá' },
        ],
        cells: cells(['BRITJ', 'BRNVT', 'BRPNG'], () => 9),
      }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PortoView', () => {
  it('título com a espera de Itajaí, 5 KPIs, barras 3D e tabela equivalente', () => {
    render(<PortoView initial={data()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Espera média para atracar em Itajaí subiu para 18 h em novembro');
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(5);
    expect(document.querySelector('[data-kpi="berth_wait"]')).toHaveTextContent('12,5 h');
    expect(document.querySelector('[data-kpi="complex_share"] [data-value]')).toHaveTextContent('55,0%');
    expect(screen.getByRole('img', { name: /Espera média para atracar por porto e mês, em horas: Itajaí, Navegantes; 3 meses/ })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Espera média por porto e mês (h)' });
    expect(table).toHaveTextContent('18,0 h');
    expect(screen.getByRole('img', { name: /^Portos de SC e do Sul por carga: Paranaguá 70\.000 t \(45,0%\); Itajaí 45\.000 t/ })).toBeInTheDocument();
  });

  it('marcar um porto de comparação chama /api/porto com a lista na URL', async () => {
    const user = userEvent.setup();
    render(<PortoView initial={data()} />);
    await user.click(screen.getByRole('checkbox', { name: 'Paranaguá' }));
    await waitFor(() => expect(screen.getByRole('img', { name: /em horas: Itajaí, Navegantes, Paranaguá/ })).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith('/api/porto?portos=BRNVT%2CBRPNG', expect.anything());
    expect(screen.getByRole('checkbox', { name: 'Paranaguá' })).toBeChecked();
  });

  it('sem dados da ANTAQ explica o motivo e mostra traços, nunca zeros', () => {
    render(<PortoView initial={empty()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Atracações em Itajaí aguardam os dados da ANTAQ');
    expect(screen.getByText(/download de dados abertos da ANTAQ está fora do ar desde 23\/06\/2026/)).toBeInTheDocument();
    expect(document.querySelector('[data-kpi="calls"] [data-value]')).toHaveTextContent('—');
    expect(document.querySelector('[data-kpi="tonnes"] [data-value]')).toHaveTextContent('—');
    expect(screen.getAllByText('Sem dados da ANTAQ ainda.').length).toBeGreaterThan(0);
  });
});
