import { describe, expect, it } from 'vitest';
import { decl, NOV } from '../testing/builders';
import { compute, meta } from './clearance_time';

describe('clearance_time', () => {
  it('liberação − registro em dias (C1: 2,25)', () => {
    const r = compute([decl({ registered_at: '2026-11-03T09:00:00-03:00', released_at: '2026-11-05T15:00:00-03:00' })], NOV);
    expect(r).toMatchObject({ value: 2.25, p90: 2.25, n: 1 });
  });
  it('declaração não liberada não entra', () => {
    expect(compute([decl({ registered_at: '2026-11-03T09:00:00-03:00' })], NOV).value).toBeNull();
  });
  it('lê declarações', () => expect(meta.input).toBe('declarations'));
});
