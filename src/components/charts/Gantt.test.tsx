import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Gantt, ganttRows, type GanttStage } from './Gantt';

const NOW = '2026-11-24T12:00:00-03:00';
const stages: GanttStage[] = [
  { id: 'transit', label: 'Trânsito', start: '2026-10-01T10:00:00-03:00', end: '2026-11-08T10:00:00-03:00', slaDays: 38 },
  { id: 'berth_wait', label: 'Espera', start: '2026-11-08T10:00:00-03:00', end: '2026-11-11T10:00:00-03:00', slaDays: 1 },
  { id: 'registration', label: 'Registro', start: null, end: null },
  { id: 'release', label: 'Liberação', start: '2026-11-22T12:00:00-03:00', end: null, slaDays: 3 },
];

it('marca a etapa que passou do prazo', () => {
  render(<Gantt label="Embarque BK-1" stages={stages} now={NOW} />);
  const spans = (id: string) => document.querySelector(`[data-stage="${id}"] [data-late]`)!;
  expect(spans('berth_wait')).toHaveAttribute('data-late', 'true');
  expect(spans('transit')).toHaveAttribute('data-late', 'false'); // exactly 38 days = on the SLA
  expect(spans('release')).toHaveAttribute('data-late', 'false');
  expect(spans('release')).toHaveAttribute('data-open', 'true');
  expect(screen.getByRole('img')).toHaveAccessibleName(/Espera 3,0 dias, 2,0 dias acima do prazo de 1,0 dia/);
  expect(screen.getByRole('img')).toHaveAccessibleName(/Registro sem registro/);
  expect(screen.getByRole('img')).toHaveAccessibleName(/Estourou: Espera\./);
});

describe('ganttRows', () => {
  it('duração, etapa em aberto até agora e excedente', () => {
    const rows = ganttRows(stages, NOW);
    expect(rows.map((r) => [r.id, r.days, r.late, r.overDays])).toEqual([
      ['transit', 38, false, 0],
      ['berth_wait', 3, true, 2],
      ['registration', null, false, 0],
      ['release', 2, false, 0],
    ]);
    expect(ganttRows([{ id: 'x', label: 'X', start: '2026-11-20T12:00:00-03:00', end: null, slaDays: 3 }], NOW)[0]).toMatchObject({ open: true, late: true, overDays: 1 });
  });

  it('sem nenhuma etapa registrada mostra estado vazio', () => {
    render(<Gantt label="BK-2" stages={[{ id: 'a', label: 'A', start: null, end: null }]} now={NOW} />);
    expect(screen.getByText(/Nenhuma etapa registrada/)).toBeInTheDocument();
  });

  it('sem estouro o resumo diz isso', () => {
    render(<Gantt label="BK-3" stages={[stages[0]!]} now={NOW} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(/Nenhuma etapa acima do prazo\./);
  });
});
