import { describe, expect, it } from 'vitest';
import { OPTS, SCENARIO } from '../testing/dd-scenario';
import { compute, meta } from './dd_days';

describe('dd_days', () => {
  it('soma os excedentes que terminam no período, separando os provisórios', () => {
    // A: 3 + 4 final; C: 4 provisional (open until today); B: 0; D: October; E: not started.
    expect(compute(SCENARIO, OPTS)).toEqual({ value: 11, n: 3, detail: { final: 7, provisional: 4 } });
  });
  it('em outubro só o contêiner D conta', () => {
    const r = compute(SCENARIO, { ...OPTS, from: '2026-10-01', to: '2026-10-31' });
    // D: demurrage 01→20 = 20 used, 13 excess; detention 20→22 = 3 used, 0 excess.
    expect(r).toEqual({ value: 13, n: 1, detail: { final: 13, provisional: 0 } });
  });
  it('null sem contêineres no período', () => expect(compute([], OPTS).value).toBeNull());
  it('menor é melhor', () => expect(meta.better).toBe('lower'));
});
