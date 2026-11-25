import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import Home from './page';

describe('página inicial provisória', () => {
  it('mostra o nome do produto como título principal', () => {
    render(<Home />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Ylumora Comex Itajaí/);
  });
});
