import { describe, expect, it } from 'vitest';
import { appNow } from './clock';

describe('appNow', () => {
  it('APP_NOW fixa o relógio fora de produção', () => {
    expect(appNow({ NODE_ENV: 'test', APP_NOW: '2026-11-24T12:00:00-03:00' }).toISOString()).toBe('2026-11-24T15:00:00.000Z');
  });
  it('produção ignora APP_NOW; valor inválido ou ausente usa o relógio real', () => {
    const before = Date.now();
    for (const env of [{ NODE_ENV: 'production', APP_NOW: '2020-01-01T00:00:00Z' }, { NODE_ENV: 'test', APP_NOW: 'ontem' }, { NODE_ENV: 'test' }]) {
      expect(appNow(env).getTime()).toBeGreaterThanOrEqual(before);
    }
  });
});
