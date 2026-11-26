import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { checkDigit, containerNumber, isValidContainer } from './iso6346';

describe('iso6346', () => {
  it.each([
    ['CSQU3054383', true],
    ['CSQU3054384', false],
    ['ABC1234567', false],
  ])('%s → %s', (n, ok) => expect(isValidContainer(n)).toBe(ok));

  it('aceita o modelo de CSV e rejeita formas erradas', () => {
    expect(isValidContainer('YLMU1234565')).toBe(true);
    expect(isValidContainer('ylmu1234565')).toBe(false);
    expect(isValidContainer('YLMX1234565')).toBe(false); // category must be U, J or Z
  });

  it('dígito 10 vira 0', () => {
    // Find a prefix whose sum mod 11 is 10 and check it is accepted with 0.
    const serial = Array.from({ length: 1000 }, (_, i) => i).find((i) => {
      const p = `YLMU${String(i).padStart(6, '0')}`;
      let s = 0;
      for (let k = 0; k < 10; k++) s += (k < 4 ? { Y: 37, L: 23, M: 24, U: 32 }[p[k] as 'Y']! : Number(p[k])) * 2 ** k;
      return s % 11 === 10;
    })!;
    expect(containerNumber('YLM', 'U', serial).at(-1)).toBe('0');
  });

  it('todo número gerado é válido e qualquer dígito trocado é recusado', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999_999 }), fc.integer({ min: 1, max: 9 }), (serial, delta) => {
        const n = containerNumber('YLM', 'U', serial);
        const wrong = n.slice(0, 10) + String((Number(n[10]) + delta) % 10);
        return isValidContainer(n) && !isValidContainer(wrong);
      }),
    );
  });

  it('rejeita prefixo inválido', () => expect(() => checkDigit('YLM1234567')).toThrow(/Prefixo/));
});
