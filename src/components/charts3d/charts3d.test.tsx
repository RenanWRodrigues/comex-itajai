import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as lite3d from '@/lib/lite3d';
import { Globe } from './Globe';
import { Bars3D } from './Bars3D';
import { Surface3D } from './Surface3D';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Globe', () => {
  it('renderiza sem erro com 0 e com 50 rotas e expõe aria-label', () => {
    const { rerender } = render(<Globe routes={[]} bars={[]} label="Rotas de Itajaí" />);
    expect(screen.getByRole('img', { name: /Rotas de Itajaí/ })).toBeInTheDocument();
    const routes = Array.from({ length: 50 }, (_, i) => ({
      path: [
        [-48.66, -26.9],
        [i * 5 - 120, 10],
      ] as [number, number][],
      color: '#22D3EE',
      width: 1,
    }));
    rerender(<Globe routes={routes} bars={[]} label="Rotas de Itajaí" />);
  });

  it('alterna Pausar/Girar e repassa zoom e centralizar ao motor', async () => {
    const handle = { setData: vi.fn(), setSpin: vi.fn(), zoom: vi.fn(), home: vi.fn(), setWorld: vi.fn(), destroy: vi.fn() };
    vi.spyOn(lite3d, 'createGlobe').mockReturnValue(handle);
    const { unmount } = render(<Globe routes={[]} bars={[]} label="Rotas" />);
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Pausar' })).toHaveAttribute('aria-pressed', 'true'); // state, not only the label
    await user.click(screen.getByRole('button', { name: 'Pausar' }));
    expect(handle.setSpin).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('button', { name: 'Girar' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'Girar' }));
    expect(handle.setSpin).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Aproximar' }));
    await user.click(screen.getByRole('button', { name: 'Afastar' }));
    expect(handle.zoom.mock.calls).toEqual([[1.2], [1 / 1.2]]);
    await user.click(screen.getByRole('button', { name: 'Centralizar' }));
    expect(handle.home).toHaveBeenCalled();
    expect(handle.setData).toHaveBeenCalledWith({ routes: [], bars: [], origin: null });
    unmount();
    expect(handle.destroy).toHaveBeenCalled();
  });

  it('carrega o mapa do próprio app e publica a estatística de quadros', async () => {
    const world = [{ name: 'Brazil', rings: [] }];
    vi.spyOn(lite3d, 'loadWorld').mockResolvedValue(world);
    const handle = { setData: vi.fn(), setSpin: vi.fn(), zoom: vi.fn(), home: vi.fn(), setWorld: vi.fn(), destroy: vi.fn() };
    const create = vi.spyOn(lite3d, 'createGlobe').mockReturnValue(handle);
    const onBarClick = vi.fn();
    render(<Globe routes={[]} bars={[]} label="Rotas" onBarClick={onBarClick} center={[-30, -8]} />);
    await waitFor(() => expect(handle.setWorld).toHaveBeenCalledWith(world));
    const opts = create.mock.calls[0]![1];
    expect(opts.center).toEqual([-30, -8]);
    opts.onStats?.({ avgFrameMs: 5, frames: 10 });
    expect(window.__lite3dStats).toEqual({ avgFrameMs: 5, frames: 10 });
    opts.onBarClick?.({ c: [0, 0], h: 0.1, color: '#fff', id: 'X' });
    expect(onBarClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'X' }));
  });

  it('mostra texto alternativo quando o canvas 2D não existe', () => {
    vi.spyOn(lite3d, 'createGlobe').mockReturnValue(null);
    render(<Globe routes={[]} bars={[]} label="Rotas" />);
    expect(screen.getByText(/não conseguiu desenhar o gráfico 3D/)).toBeInTheDocument();
  });

  it('começa parado com prefers-reduced-motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    render(<Globe routes={[]} bars={[]} label="Rotas" />);
    expect(screen.getByRole('button', { name: 'Girar' })).toBeInTheDocument();
  });
});

describe('Bars3D e Surface3D', () => {
  it('Bars3D desenha, envia dados e usa a dica padrão', () => {
    const handle = { setData: vi.fn(), setSpin: vi.fn(), zoom: vi.fn(), home: vi.fn(), destroy: vi.fn() };
    const create = vi.spyOn(lite3d, 'createBars3D').mockReturnValue(handle);
    const cells = [{ i: 0, j: 1, v: 3 }];
    render(<Bars3D x={['A']} y={['jun', 'jul']} cells={cells} label="Demurrage por armador" />);
    expect(screen.getByRole('img', { name: 'Demurrage por armador' })).toBeInTheDocument();
    expect(screen.getByTestId('bars3d')).toBeInTheDocument();
    expect(handle.setData).toHaveBeenCalledWith(cells, undefined);
    expect(create.mock.calls[0]![1].tip?.({ i: 0, j: 1, v: 3 })).toEqual({ title: 'A · jul' });
  });

  it('Bars3D usa a dica recebida e mostra fallback sem canvas', () => {
    const tip = vi.fn(() => ({ title: 'x' }));
    const create = vi.spyOn(lite3d, 'createBars3D');
    const { unmount } = render(<Bars3D x={['A']} y={['jun']} cells={[]} label="B" tip={tip} max={10} />);
    create.mock.calls[0]![1].tip?.({ i: 0, j: 0, v: 1 });
    expect(tip).toHaveBeenCalled();
    unmount();
    create.mockReturnValue(null);
    render(<Bars3D x={['A']} y={['jun']} cells={[]} label="B" />);
    expect(screen.getByText(/não conseguiu desenhar/)).toBeInTheDocument();
  });

  it('Surface3D desenha, envia a grade e usa a dica padrão ou a recebida', () => {
    const handle = { setData: vi.fn(), setSpin: vi.fn(), zoom: vi.fn(), home: vi.fn(), destroy: vi.fn() };
    const create = vi.spyOn(lite3d, 'createSurface3D').mockReturnValue(handle);
    const grid = [
      [1, 2],
      [3, 4],
    ];
    const { rerender } = render(<Surface3D x={['S1', 'S2']} y={['a', 'b']} grid={grid} label="Etapas" />);
    expect(screen.getByTestId('surface3d')).toBeInTheDocument();
    expect(handle.setData).toHaveBeenCalledWith(grid, undefined);
    const quad = { i: 0, j: 1, value: 2.5, corners: [] as never };
    expect(create.mock.calls[0]![1].tip?.(quad)).toEqual({ title: 'S1 · b' });
    rerender(<Surface3D x={['S1', 'S2']} y={['a', 'b']} grid={grid} label="Etapas" tip={() => ({ title: 'custom' })} />);
    expect(create.mock.calls[0]![1].tip?.(quad)).toEqual({ title: 'custom' });
  });

  it('Surface3D mostra fallback sem canvas', () => {
    vi.spyOn(lite3d, 'createSurface3D').mockReturnValue(null);
    render(<Surface3D x={['a']} y={['b']} grid={[[1]]} label="S" />);
    expect(screen.getByText(/não conseguiu desenhar/)).toBeInTheDocument();
  });
});
