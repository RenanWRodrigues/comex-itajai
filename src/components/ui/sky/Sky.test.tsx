import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Sky, drawStars } from './Sky';
import { generateStars } from './stars';

describe('Sky', () => {
  it('é decorativo, fixo e desenha as estrelas no canvas', () => {
    render(<Sky />);
    const sky = screen.getByTestId('sky');
    expect(sky).toHaveAttribute('aria-hidden', 'true');
    const canvas = sky.querySelector('canvas')!;
    expect(canvas.width).toBe(window.innerWidth);
    expect(sky.querySelectorAll('ellipse')).toHaveLength(6); // 2 órbitas + 4 galáxias
  });

  it('redesenha no resize e para de ouvir ao desmontar', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });
    const { unmount } = render(<Sky />);
    const canvas = screen.getByTestId('sky').querySelector('canvas')!;
    window.innerWidth = 640;
    window.dispatchEvent(new Event('resize'));
    expect(canvas.width).toBe(640);
    unmount();
    window.innerWidth = 320;
    window.dispatchEvent(new Event('resize'));
    expect(canvas.width).toBe(640);
    raf.mockRestore();
  });
});

describe('drawStars', () => {
  it('pinta um arco por estrela e restaura a opacidade', () => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const arc = vi.spyOn(ctx, 'arc');
    drawStars(ctx, generateStars(1, 140, 100), 2);
    expect(arc).toHaveBeenCalledTimes(10);
    expect(ctx.globalAlpha).toBe(1);
  });
});
