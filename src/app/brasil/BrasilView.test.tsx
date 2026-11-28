import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as lite3d from '@/lib/lite3d';
import type { BrasilData } from '@/db/queries/brasil';
import { BrasilView } from './BrasilView';

const months = ['2026-01', '2026-02', '2026-03'];
function data(over: Partial<BrasilData> = {}): BrasilData {
  return {
    filters: { flow: 'import', recorte: 'brasil', year: null, month: null, sh2: null },
    latest: '2026-03',
    year: 2026,
    month: 3,
    years: [2026, 2025],
    period: { from: '2026-01-01', to: '2026-03-01' },
    kpis: { fob: 1.4e9, fob_yoy: 0.1667, previous: 1.2e9, share_itajai: 0.032, price_per_kg: 2, freight_share: 0.06, hhi: 3100, countries: 2 },
    partners: [
      { iso3: 'CHN', fob_usd: 1.2e9, previous_usd: 1e9, yoy: 0.2, share: 0.857, kg: 6e8, price_per_kg: 2, trend: 'up' },
      { iso3: 'USA', fob_usd: 2e8, previous_usd: 2e8, yoy: 0, share: 0.143, kg: 1e8, price_per_kg: 2, trend: 'flat' },
    ],
    months,
    series: months.map((ym, i) => ({ ym, fob_usd: (i + 4) * 1e8, previous_usd: i === 2 ? null : 4e8 })),
    surface: { countries: ['CHN', 'USA'], grid: [[6e8, 0, 6e8], [0, 2e8, 0]] },
    split: { by: 'country_iso3', rows: [{ key: 'CHN', total: 2e8, volume: -6e8, price: 8e8, fob_usd: 1.2e9, previous_usd: 1e9 }] },
    sh2Options: [],
    names: { CHN: 'China', USA: 'Estados Unidos' },
    updated: '2026-04-05',
    ...over,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.spyOn(lite3d, 'loadWorld').mockResolvedValue([]);
  fetchMock = vi.fn(async () => Response.json(data({ filters: { flow: 'import', recorte: 'urf-itajai', year: null, month: null, sh2: null }, split: { by: 'sh4', rows: [] }, sh2Options: ['84'] })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('BrasilView', () => {
  it('título-achado, 6 KPIs, globo e ranking com os mesmos números', () => {
    render(<BrasilView initial={data()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('O Brasil importou US$ 1,4 bi em jan–mar/2026; China lidera');
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(6);
    expect(document.querySelector('[data-kpi="fob_yoy"] [data-value]')).toHaveTextContent('+16,7%');
    expect(document.querySelector('[data-kpi="hhi"]')).toHaveTextContent('muito concentrado');
    expect(screen.getByRole('img', { name: /^Parceiros comerciais do Brasil nas importações de jan–mar\/2026: China US\$ 1,2 bi \(\+20,0%\)/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^Ranking de países: China US\$ 1,2 bi \(\+20,0%\)/ })).toBeInTheDocument();
    expect(screen.getByText(/Fonte: Comex Stat \(MDIC\/Secex\), atualizado em 05\/04\/2026/)).toBeInTheDocument();
  });

  it('decomposição: atributos somam e a tabela mostra US$ milhões com sinal', () => {
    render(<BrasilView initial={data()} />);
    const row = document.querySelector('[data-split-row]')!;
    expect(Number(row.getAttribute('data-volume')) + Number(row.getAttribute('data-price'))).toBe(Number(row.getAttribute('data-total')));
    expect(row).toHaveTextContent('China');
    expect(row).toHaveTextContent('+200,0');
    expect(row).toHaveTextContent('-600,0');
    expect(screen.getByText(/Os 10 maiores países do período/)).toBeInTheDocument();
  });

  it('recorte chama /api/brasil e troca o título; SH2 aparece quando há produto', async () => {
    const user = userEvent.setup();
    render(<BrasilView initial={data()} />);
    await user.selectOptions(screen.getByLabelText('Recorte'), 'urf-itajai');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Itajaí responde por 3,2% das importações do Brasil; China lidera'));
    expect(fetchMock).toHaveBeenCalledWith('/api/brasil?recorte=urf-itajai', expect.anything());
    expect(window.location.search).toBe('?recorte=urf-itajai');
    expect(within(screen.getByLabelText('Capítulo SH2')).getByRole('option', { name: 'SH2 84' })).toBeInTheDocument();
    expect(screen.getByText(/com peso para decompor/)).toBeInTheDocument();
  });

  it('sem dados do Comex Stat: explica e não inventa números', () => {
    render(<BrasilView initial={data({ latest: null, years: [], kpis: { fob: null, fob_yoy: null, previous: 0, share_itajai: null, price_per_kg: null, freight_share: null, hhi: null, countries: 0 }, partners: [], surface: { countries: [], grid: [] }, split: { by: 'country_iso3', rows: [] } })} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sem dados do Comex Stat para o Brasil em jan–mar/2026');
    expect(screen.getByText(/a ingestão \(pnpm ingest --source=comexstat\) não rodou/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /sem dados do Comex Stat/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Ano')).toBeNull();
    expect(document.querySelector('[data-kpi="fob"] [data-value]')).toHaveTextContent('—');
  });
});
