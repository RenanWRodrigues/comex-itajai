import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fmtInt } from '@/domain/format';
import { DataTable, sortRows, type DataColumn } from './DataTable';

type Route = { port: string; teus: number | null; otd: number };
const ROWS: Route[] = [
  { port: 'Xangai', teus: 1366, otd: 0.71 },
  { port: 'Roterdã', teus: 642, otd: 0.88 },
  { port: 'Houston', teus: null, otd: 0.95 },
  { port: 'Buenos Aires', teus: 9233, otd: 0.97 },
];
const COLS: DataColumn<Route>[] = [
  { key: 'port', header: 'Rota' },
  { key: 'teus', header: 'TEUs', numeric: true, render: (r) => fmtInt(r.teus) },
  { key: 'otd', header: 'OTD', numeric: true, sortable: false },
];

const firstColumn = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0]!.textContent);

it('ordena por coluna numérica e mantém alinhamento à direita', async () => {
  const user = userEvent.setup();
  render(<DataTable caption="Rotas" columns={COLS} rows={ROWS} rowKey={(r) => r.port} />);
  const header = screen.getByRole('columnheader', { name: /TEUs/ });
  await user.click(within(header).getByRole('button'));
  expect(header).toHaveAttribute('aria-sort', 'descending');
  expect(firstColumn()).toEqual(['Buenos Aires', 'Xangai', 'Roterdã', 'Houston']); // empty value last
  const teusCells = screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[1]!);
  for (const c of teusCells) expect(c.className).toMatch(/num/);
  expect(header.className).toMatch(/num/);
  expect(teusCells[0]).toHaveTextContent('9.233');

  await user.click(within(header).getByRole('button'));
  expect(header).toHaveAttribute('aria-sort', 'ascending');
  expect(firstColumn()).toEqual(['Roterdã', 'Xangai', 'Buenos Aires', 'Houston']);
});

describe('DataTable', () => {
  it('texto ordena em ordem alfabética pt-BR pelo teclado; coluna não ordenável não tem botão', async () => {
    const user = userEvent.setup();
    render(<DataTable caption="Rotas" columns={COLS} rows={ROWS} rowKey={(r) => r.port} />);
    within(screen.getByRole('columnheader', { name: /Rota/ })).getByRole('button').focus();
    await user.keyboard('{Enter}');
    expect(firstColumn()).toEqual(['Buenos Aires', 'Houston', 'Roterdã', 'Xangai']);
    expect(within(screen.getByRole('columnheader', { name: 'OTD' })).queryByRole('button')).toBeNull();
    expect(screen.getByRole('table')).toHaveAccessibleName(/ordenada por Rota crescente/);
  });

  it('ordem inicial, rótulos para o modo empilhado e estado vazio', () => {
    const { unmount } = render(<DataTable caption="Rotas" columns={COLS} rows={ROWS} rowKey={(r) => r.port} initialSort={{ key: 'teus', dir: 'asc' }} />);
    expect(firstColumn()[0]).toBe('Roterdã');
    expect(screen.getAllByRole('cell')[1]).toHaveAttribute('data-label', 'TEUs');
    expect(screen.getByRole('region', { name: 'Rotas' })).toHaveAttribute('tabindex', '0');
    unmount();
    render(<DataTable caption="Vazia" columns={COLS} rows={[]} rowKey={(r) => r.port} />);
    expect(screen.getByText(/Sem dados/)).toBeInTheDocument();
  });

  it('sortRows é estável e usa sortValue', () => {
    const col: DataColumn<Route> = { key: 'x', header: 'X', sortValue: (r) => (r.otd > 0.9 ? 1 : 0) };
    expect(sortRows(ROWS, col, 'asc').map((r) => r.port)).toEqual(['Xangai', 'Roterdã', 'Houston', 'Buenos Aires']);
    expect(sortRows(ROWS, col, 'desc').map((r) => r.port)).toEqual(['Houston', 'Buenos Aires', 'Xangai', 'Roterdã']);
  });
});
