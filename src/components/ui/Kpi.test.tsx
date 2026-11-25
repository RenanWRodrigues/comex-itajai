import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Kpi } from './Kpi';

describe('Kpi', () => {
  it('mostra valor, nota e semântica sem depender só de cor', () => {
    render(<Kpi label="OTIF" value="77,1%" note="meta 95%" tone="bad" />);
    expect(screen.getByText('OTIF')).toBeInTheDocument();
    expect(screen.getByText('meta 95%')).toHaveAttribute('data-tone', 'bad');
    expect(screen.getByText('fora da meta')).toHaveClass('sr-only');
  });

  it('expõe o id e o valor para testes e filtros', () => {
    const { container } = render(<Kpi id="otd" label="OTD" value="80,4%" />);
    const kpi = container.querySelector('[data-kpi="otd"]');
    expect(kpi?.querySelector('[data-value]')).toHaveTextContent('80,4%');
  });

  it('omite nota e texto de semântica quando não há meta', () => {
    const { container } = render(<Kpi label="TEUs" value="1.366" />);
    expect(container.querySelector('[data-tone]')).toBeNull();
    expect(container.querySelector('.sr-only')).toBeNull();
  });
});
