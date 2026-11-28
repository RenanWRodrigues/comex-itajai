import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as lite3d from '@/lib/lite3d';
import type { PrazosData } from '@/db/queries/prazos';
import { STAGES } from '@/domain/kpis/stage_breakdown';
import { PrazosView } from './PrazosView';

const channel = (count: number, d: number | null) => ({ count, share: count / 100, clearance_days: d, clearance_n: count });
const stages = STAGES.map((s, i) => ({ id: s.id, label: s.label, mean: i === 0 ? 28 : 1, p90: i === 0 ? 42 : 1.5, n: 10, missing: 0, invalid: 0 }));

function data(): PrazosData {
  return {
    filters: { flow: 'all', period: 90, carrier: null, booking: null },
    period: { from: '2026-08-27', to: '2026-11-24' },
    now: '2026-11-24T15:00:00.000Z',
    kpis: {
      lead_time: { value: 37.8, p90: 49.7, n: 400 },
      clearance_time: { value: 1.1, p90: 3.3, n: 480 },
      green_share: 0.865,
      red_days: 5.7,
      dwell_time: { value: 5.3, p90: 9.2, n: 300 },
    },
    stages,
    weeks: [
      { from: '2026-11-09', to: '2026-11-15', label: '09/11' },
      { from: '2026-11-16', to: '2026-11-22', label: '16/11' },
    ],
    grid: STAGES.map((_, j) => (j === 0 ? [29.4, null] : [1, 1.2])),
    stageLabels: STAGES.map((s) => s.label),
    channels: { verde: channel(86, 0.5), amarelo: channel(6, 2.7), vermelho: channel(7, 5.7), cinza: channel(1, null) },
    declarations: 100,
    slowest: [
      {
        booking_ref: 'SIM-00030',
        carrier: 'F',
        port: 'CNSHA',
        atd: '2026-08-01T10:00:00.000Z',
        delivered_at: '2026-10-02T10:00:00.000Z',
        lead_days: 62.7,
        stage: 'release',
        stage_label: 'Liberação',
        stage_days: 17.2,
        over_p90: 14.2,
        stages: [
          { id: 'transit', label: 'Trânsito', start: '2026-08-01T10:00:00.000Z', end: '2026-09-08T10:00:00.000Z', slaDays: 42 },
          { id: 'release', label: 'Liberação', start: '2026-09-10T10:00:00.000Z', end: '2026-09-27T15:00:00.000Z', slaDays: 3 },
        ],
      },
    ],
    carriers: [{ id: 'F', name: 'Armador F' }],
    source: 'sim',
  };
}

beforeEach(() => {
  vi.spyOn(lite3d, 'loadWorld').mockResolvedValue([]);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(data())),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PrazosView', () => {
  it('título com o lead time e a etapa que mais pesa, 5 KPIs e tabela equivalente da superfície', () => {
    render(<PrazosView initial={data()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Lead time médio de 37,8 dias; trânsito é a etapa que mais pesa');
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(5);
    const grid = screen.getByRole('table', { name: /Etapas por semana/ });
    const transit = within(grid).getAllByRole('row')[1]!;
    expect(transit).toHaveTextContent('Trânsito');
    expect(transit).toHaveTextContent('29,4');
    expect(transit).toHaveTextContent('—');
  });

  it('escolher um embarque abre o Gantt com a etapa acima do p90 destacada, sem nova consulta', async () => {
    const user = userEvent.setup();
    render(<PrazosView initial={data()} />);
    expect(screen.getByText(/Escolha um embarque na tabela dos maiores lead times/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver etapas do embarque SIM-00030' }));
    expect(screen.getByRole('heading', { name: /Embarque SIM-00030/ })).toBeInTheDocument();
    expect(document.querySelector('[data-stage="release"] [data-late="true"]')).not.toBeNull();
    expect(document.querySelector('[data-stage="transit"] [data-late="false"]')).not.toBeNull();
    expect(window.location.search).toBe('?embarque=SIM-00030');
    expect(fetch).not.toHaveBeenCalled();
  });
});
