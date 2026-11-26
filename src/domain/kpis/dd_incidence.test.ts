import { describe, expect, it } from 'vitest';
import { OPTS, SCENARIO } from '../testing/dd-scenario';
import { compute, meta } from './dd_incidence';

describe('dd_incidence', () => {
  it('com excedente ÷ com uso encerrado no período', () => {
    // Closed in November: A (excess) and B (none). C is open; D closed in October.
    expect(compute(SCENARIO, OPTS)).toEqual({ value: 0.5, n: 2, detail: { with_excess: 1 } });
  });
  it('null sem contêineres encerrados', () => expect(compute([], OPTS).value).toBeNull());
  it('referência é a devolução do vazio', () => expect(meta.refDate).toBe('empty_returned_at'));
});
