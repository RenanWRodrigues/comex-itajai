import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LineChart } from './LineChart';

it('desenha uma linha por série e descreve o gráfico', () => {
  render(
    <LineChart
      label="Dólar × DXY"
      series={[
        {
          name: 'USD/BRL',
          points: [
            ['2026-10-01', 5.2],
            ['2026-11-01', 5.6],
          ],
        },
      ]}
    />,
  );
  expect(screen.getByRole('img', { name: /Dólar × DXY/ })).toBeInTheDocument();
  expect(document.querySelectorAll('path[data-series]')).toHaveLength(1);
});

it('mostra estado vazio quando não há pontos', () => {
  render(<LineChart label="x" series={[]} />);
  expect(screen.getByText(/sem dados/i)).toBeInTheDocument();
});

describe('LineChart', () => {
  const two = [
    {
      name: 'Itajaí',
      points: [
        ['2026-07', 80],
        ['2026-08', 90],
        ['2026-09', 100],
      ] as const,
    },
    {
      name: 'Brasil',
      points: [
        ['2026-07', 2000],
        ['2026-08', 2100],
        ['2026-09', null],
      ] as const,
    },
  ];

  it('resumo acessível com valores, meta e legenda em texto', () => {
    render(<LineChart label="OTD mensal" series={[two[0]!]} target={{ value: 95, label: 'meta 95' }} format={(v) => `${v}`} />);
    const img = screen.getByRole('img');
    expect(img).toHaveAccessibleName('OTD mensal. Itajaí: de 80 (07/2026) a 100 (09/2026), mínimo 80 e máximo 100. meta 95: 95.');
    expect(screen.getByText('meta 95', { selector: 'text' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Legenda' })).toHaveTextContent('meta 95');
  });

  it('base 100 coloca séries de escalas diferentes na mesma régua; nulos ficam de fora', () => {
    render(<LineChart label="FOB" series={two} rebase />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(
      'FOB (base 100). Itajaí: de 100,0 (07/2026) a 125,0 (09/2026), mínimo 100,0 e máximo 125,0. Brasil: de 100,0 (07/2026) a 105,0 (08/2026), mínimo 100,0 e máximo 105,0.',
    );
    expect(document.querySelectorAll('path[data-series]')).toHaveLength(2);
  });

  it('marca eventos e mostra série de um ponto como marcador', () => {
    render(<LineChart label="PTAX" series={[{ name: 'USD', points: [['2026-11-10', 5.4]] }]} events={[{ date: '2026-11-10', label: 'Copom' }]} />);
    expect(screen.getByText('Copom')).toBeInTheDocument();
    expect(document.querySelector('circle[data-series="USD"]')).not.toBeNull();
  });

  it('tooltip com os valores do ponto mais próximo, dentro da área do gráfico', () => {
    const { container } = render(<LineChart label="FOB" series={two} format={(v) => `${v}`} />);
    const overlay = container.querySelector('rect')!;
    fireEvent.pointerMove(overlay, { clientX: 10_000, clientY: 10 });
    const tip = screen.getByRole('tooltip', { hidden: true });
    expect(tip).toHaveTextContent('01/09/2026');
    expect(tip).toHaveTextContent('Itajaí: 100');
    expect(tip).not.toHaveTextContent('Brasil'); // no value that month
    const left = Number.parseFloat(tip.style.left);
    expect(left + 180).toBeLessThanOrEqual(640); // clamped inside the 640 px fallback width
    fireEvent.pointerLeave(overlay);
    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull();
  });
});
