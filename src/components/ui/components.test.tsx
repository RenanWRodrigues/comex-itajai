import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Card } from './Card';
import { Pill } from './Pill';
import { SourceBadge } from './SourceBadge';
import { SegmentedControl } from './SegmentedControl';
import { Select } from './Select';
import { Table, type Column } from './Table';
import { Legend } from './Legend';
import { Tooltip } from './Tooltip';
import { EmptyState, ErrorState, Skeleton } from './states';
import { DashboardShell } from './DashboardShell';

describe('Card', () => {
  it('é uma região nomeada pelo título, com subtítulo e ações', () => {
    render(
      <Card title="Desempenho por rota" subtitle="90 dias" actions={<button type="button">Pausar</button>}>
        conteúdo
      </Card>,
    );
    const region = screen.getByRole('region', { name: /Desempenho por rota/ });
    expect(within(region).getByText('90 dias')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Pausar' })).toBeInTheDocument();
  });

  it('funciona sem subtítulo nem ações', () => {
    render(<Card title="Canais">x</Card>);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Canais');
  });
});

describe('Pill e SourceBadge', () => {
  it('Pill leva o tom e o texto', () => {
    render(<Pill tone="warn">3 dias</Pill>);
    expect(screen.getByText('3 dias')).toHaveAttribute('data-tone', 'warn');
  });

  it.each([
    ['sim', 'exemplo'],
    ['live', 'ao vivo'],
    ['ref', 'referência'],
  ] as const)('selo %s diz "%s"', (kind, text) => {
    render(<SourceBadge kind={kind} />);
    expect(screen.getByText(text)).toHaveAttribute('data-source', kind);
  });
});

describe('SegmentedControl', () => {
  const options = [
    { value: 'all', label: 'Todos' },
    { value: 'import', label: 'Importação' },
    { value: 'export', label: 'Exportação' },
  ] as const;

  it('marca a opção ativa com aria-pressed e avisa a troca', async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Fluxo" options={options} value="all" onChange={onChange} />);
    const group = screen.getByRole('group', { name: 'Fluxo' });
    expect(within(group).getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'Importação' }));
    expect(onChange).toHaveBeenCalledWith('import');
  });

  it('não dispara troca ao clicar na opção já ativa', async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Fluxo" options={options} value="all" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Todos' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Select', () => {
  it('tem rótulo visível e avisa o valor escolhido', async () => {
    const onChange = vi.fn();
    render(
      <Select
        label="Armador"
        value="all"
        onChange={onChange}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'A', label: 'Armador A' },
        ]}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText('Armador'), 'A');
    expect(onChange).toHaveBeenCalledWith('A');
  });
});

describe('Table', () => {
  type Row = { port: string; teus: number; otd: string | null };
  const columns: Column<Row>[] = [
    { key: 'port', header: 'Porto' },
    { key: 'teus', header: 'TEUs', numeric: true, render: (r) => r.teus.toLocaleString('pt-BR') },
    { key: 'otd', header: 'OTD', numeric: true },
  ];
  const rows: Row[] = [
    { port: 'Xangai', teus: 1366, otd: '81,0%' },
    { port: 'Roterdã', teus: 420, otd: null },
  ];

  it('é nomeada pela legenda e alinha números à direita', () => {
    render(<Table caption="Desempenho por rota" columns={columns} rows={rows} rowKey={(r) => r.port} />);
    const table = screen.getByRole('table', { name: 'Desempenho por rota' });
    expect(screen.getByRole('region', { name: 'Desempenho por rota' })).toHaveAttribute('tabindex', '0');
    const cell = within(table).getByText('1.366');
    expect(cell.className).toMatch(/num/);
    expect(cell).toHaveAttribute('data-label', 'TEUs');
  });

  it('mostra traço para valor ausente', () => {
    render(<Table caption="t" columns={columns} rows={rows} rowKey={(r) => r.port} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('explica quando não há linhas', () => {
    render(
      <Table
        caption="t"
        captionHidden
        columns={columns}
        rows={[]}
        rowKey={(r) => r.port}
        emptyMessage="Nenhuma rota no período."
      />,
    );
    expect(screen.getByText('Nenhuma rota no período.')).toBeInTheDocument();
    expect(screen.getByText('t')).toHaveClass('sr-only');
  });
});

describe('Legend', () => {
  it('lista cada item com texto', () => {
    render(
      <Legend
        items={[
          { label: 'No prazo', swatch: 'cy' },
          { label: 'Atrasado', swatch: 'mg', shape: 'dot' },
        ]}
      />,
    );
    const list = screen.getByRole('list', { name: 'Legenda' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['No prazo', 'Atrasado']);
  });
});

describe('Tooltip', () => {
  it('aparece só quando aberto, na posição dada', () => {
    const { rerender } = render(
      <Tooltip open={false} left={10} top={20}>
        US$ 82 mil
      </Tooltip>,
    );
    expect(screen.queryByRole('tooltip')).toBeNull();
    rerender(
      <Tooltip open left={10} top={20}>
        US$ 82 mil
      </Tooltip>,
    );
    expect(screen.getByRole('tooltip')).toHaveStyle({ left: '10px', top: '20px' });
  });
});

describe('estados', () => {
  it('EmptyState explica o vazio', () => {
    render(<EmptyState message="Os alertas valem para a importação." />);
    expect(screen.getByRole('status')).toHaveTextContent('valem para a importação');
  });

  it('ErrorState oferece tentar de novo', async () => {
    const retry = vi.fn();
    render(<ErrorState message="Não foi possível carregar." onRetry={retry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar.');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('ErrorState sem ação não mostra botão', () => {
    render(<ErrorState message="Falhou." />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('Skeleton anuncia carregamento', () => {
    render(<Skeleton lines={2} />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Carregando…')).toBeInTheDocument();
  });
});

describe('DashboardShell', () => {
  it('monta fundo, logo, título-achado com destaque, selo e filtros', () => {
    render(
      <DashboardShell
        section="Comex Marítimo · Itajaí–Navegantes"
        subtitle="Torre de controle"
        headline="OTIF de 77,1% e US$ 82 mil em demurrage"
        highlight="77,1%"
        lede="Pior rota: Xangai."
        source="sim"
        filters={<button type="button">Importação</button>}
        updated="Atualizado em 24/11/2026"
      >
        <p>conteúdo</p>
      </DashboardShell>,
    );
    expect(screen.getByTestId('sky')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByAltText('Ylumora AI')).toBeInTheDocument();
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('OTIF de 77,1% e US$ 82 mil em demurrage');
    expect(h1.querySelector('em')).toHaveTextContent('77,1%');
    expect(screen.getByText('exemplo')).toBeInTheDocument();
    expect(screen.getByRole('search', { name: 'Filtros' })).toHaveTextContent('Atualizado em 24/11/2026');
  });

  it('título sem destaque e sem filtros', () => {
    render(
      <DashboardShell section="Fontes" headline="Todas as fontes em dia">
        x
      </DashboardShell>,
    );
    expect(screen.getByRole('heading', { level: 1 }).querySelector('em')).toBeNull();
    expect(screen.queryByRole('search')).toBeNull();
  });
});
