import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { fmtPct } from '@/domain/format';
import { BarList } from './BarList';
import { DonutLite, limitSlices } from './DonutLite';
import { Sparkline } from './Sparkline';
import { StackedBar } from './StackedBar';
import { StageBars } from './StageBars';

describe('BarList', () => {
  it('ranking do maior para o menor com valor exato em cada linha', () => {
    render(
      <BarList
        label="OTD por rota"
        format={(v) => fmtPct(v)}
        domainMax={1}
        items={[
          { key: 'a', label: 'Roterdã', value: 0.88, tone: 'warn', valueNote: 'atenção' },
          { key: 'b', label: 'Xangai', value: 0.71, tone: 'bad', note: '1.366 TEUs' },
          { key: 'c', label: 'Houston', value: 0.95, tone: 'good' },
          { key: 'd', label: 'Lima', value: null },
        ]}
      />,
    );
    expect(screen.getByRole('img')).toHaveAccessibleName('OTD por rota: Houston 95,0%; Roterdã 88,0% (atenção); Xangai 71,0%; Lima sem dados.');
    const fills = document.querySelectorAll<HTMLElement>('li i');
    expect([...fills].map((f) => f.style.width)).toEqual(['95%', '88%', '71%', '0%']);
  });

  it('ordem dada e estado vazio', () => {
    const { unmount } = render(<BarList label="x" sort={false} items={[{ key: '1', label: 'B', value: 1 }, { key: '2', label: 'A', value: 2 }]} />);
    expect(screen.getByRole('img')).toHaveAccessibleName('x: B 1,0; A 2,0.');
    unmount();
    render(<BarList label="vazio" items={[]} />);
    expect(screen.getByRole('img', { name: 'vazio: sem dados' })).toBeInTheDocument();
  });
});

describe('StageBars', () => {
  it('etapas na ordem da jornada com p90; etapa sem dado mostra traço', () => {
    render(
      <StageBars
        label="Onde o prazo é consumido"
        stages={[
          { id: 'transit', label: 'Trânsito', mean: 28.5, p90: 39 },
          { id: 'berth_wait', label: 'Espera', mean: 1.5, p90: null },
          { id: 'release', label: 'Liberação', mean: null },
        ]}
      />,
    );
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Onde o prazo é consumido: Trânsito 28,5 dias (p90 39,0 dias); Espera 1,5 dias; Liberação sem dados. Soma das médias 30,0 dias.',
    );
    expect(document.querySelector('[data-stage="release"]')).toHaveTextContent('—');
  });
  it('nenhuma etapa medida → vazio', () => {
    render(<StageBars label="x" stages={[{ id: 'a', label: 'A', mean: null }]} />);
    expect(screen.getByText(/Sem etapas medidas/)).toBeInTheDocument();
  });
});

describe('StackedBar', () => {
  it('participação de cada canal na legenda e no resumo', () => {
    render(
      <StackedBar
        label="Canais"
        segments={[
          { key: 'verde', label: 'Verde', value: 75, tone: 'good' },
          { key: 'amarelo', label: 'Amarelo', value: 15, tone: 'warn', note: '2,1 dias' },
          { key: 'vermelho', label: 'Vermelho', value: 10, tone: 'bad' },
          { key: 'cinza', label: 'Cinza', value: 0, tone: 'ref' },
        ]}
      />,
    );
    expect(screen.getByRole('img')).toHaveAccessibleName('Canais: Verde 75,0% (75), Amarelo 15,0% (15), Vermelho 10,0% (10), Cinza 0,0% (0).');
    expect(document.querySelectorAll('[class*="stack"] > i')).toHaveLength(3);
    expect(screen.getByText(/2,1 dias/)).toBeInTheDocument();
  });
  it('total zero → vazio', () => {
    render(<StackedBar label="x" segments={[{ key: 'a', label: 'A', value: 0, tone: 'good' }]} />);
    expect(screen.getByText(/Sem dados/)).toBeInTheDocument();
  });
});

describe('DonutLite', () => {
  it('no máximo 4 fatias: o resto vira "Outros"', () => {
    const s = limitSlices([
      { label: 'A', value: 50, tone: 'good' },
      { label: 'B', value: 20, tone: 'warn' },
      { label: 'C', value: 15, tone: 'bad' },
      { label: 'D', value: 10, tone: 'ref' },
      { label: 'E', value: 5, tone: 'ref' },
      { label: 'Z', value: 0, tone: 'ref' },
    ]);
    expect(s.map((x) => [x.label, x.value])).toEqual([
      ['A', 50],
      ['B', 20],
      ['C', 15],
      ['Outros', 15],
    ]);
    expect(limitSlices([{ label: 'A', value: 1, tone: 'good' }])).toHaveLength(1);
  });

  it('desenha os arcos e descreve participação e valor', () => {
    render(
      <DonutLite
        label="Participação de Itajaí"
        centerLabel="do Brasil"
        slices={[
          { label: 'Itajaí', value: 25, tone: 'good' },
          { label: 'Resto do Brasil', value: 75, tone: 'ref' },
        ]}
      />,
    );
    expect(screen.getByRole('img')).toHaveAccessibleName('Participação de Itajaí: Itajaí 25,0% (25), Resto do Brasil 75,0% (75).');
    expect(document.querySelectorAll('svg path')).toHaveLength(2);
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText('do Brasil')).toBeInTheDocument();
  });

  it('sem valores → vazio', () => {
    render(<DonutLite label="x" slices={[]} />);
    expect(screen.getByText(/Sem dados/)).toBeInTheDocument();
  });
});

describe('Sparkline', () => {
  it('resumo com primeiro, último, mínimo e máximo; ignora nulos', () => {
    render(<Sparkline label="OTD semanal" values={[0.8, null, 0.7, 0.9]} format={(v) => fmtPct(v, 0)} tone="warn" />);
    expect(screen.getByRole('img')).toHaveAccessibleName('OTD semanal: de 80% a 90%, mínimo 70% e máximo 90%.');
    expect(document.querySelector('svg path')).not.toBeNull();
  });
  it('menos de 2 pontos → traço', () => {
    render(<Sparkline label="x" values={[1, null]} />);
    expect(screen.getByRole('img', { name: 'x: dados insuficientes' })).toHaveTextContent('—');
  });
  it('série constante não divide por zero', () => {
    render(<Sparkline label="c" values={[2, 2, 2]} />);
    expect(document.querySelector('svg path')!.getAttribute('d')).not.toMatch(/NaN/);
  });
});
