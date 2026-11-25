import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { splitHighlight } from './highlight';
import { placeTooltip } from './Tooltip';

describe('splitHighlight', () => {
  it('separa o trecho destacado', () => {
    expect(splitHighlight('OTIF de 77,1% e US$ 82 mil', '77,1%')).toEqual(['OTIF de ', '77,1%', ' e US$ 82 mil']);
  });
  it('null sem destaque ou quando o trecho não aparece', () => {
    expect(splitHighlight('OTIF de 77,1%')).toBeNull();
    expect(splitHighlight('OTIF de 77,1%', '80%')).toBeNull();
  });
});

describe('placeTooltip', () => {
  const bounds = { w: 400, h: 300 };
  const size = { w: 100, h: 40 };

  it('fica à direita e abaixo do ponteiro quando cabe', () => {
    expect(placeTooltip(50, 50, size, bounds)).toEqual({ left: 62, top: 62 });
  });

  it('vira para a esquerda e para cima perto da borda', () => {
    expect(placeTooltip(390, 290, size, bounds)).toEqual({ left: 278, top: 238 });
  });

  it('nunca sai da área, para qualquer ponteiro', () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 450 }), fc.integer({ min: -50, max: 350 }), (x, y) => {
        const p = placeTooltip(x, y, size, bounds);
        return p.left >= 0 && p.top >= 0 && p.left + size.w <= bounds.w && p.top + size.h <= bounds.h;
      }),
    );
  });

  it('encosta em 0 quando o tooltip é maior que a área', () => {
    expect(placeTooltip(10, 10, { w: 500, h: 400 }, bounds)).toEqual({ left: 0, top: 0 });
  });
});
