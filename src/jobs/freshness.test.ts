import { expect, it } from 'vitest';
import { freshness } from './freshness';

it('marca BCB atrasado após 1 dia útil', () => {
  expect(freshness('bcb', { lastSuccess: '2026-11-20T14:00:00-03:00', now: '2026-11-24T15:00:00-03:00' }).status).toBe('late');
});
it('considera fim de semana para BCB', () => {
  expect(freshness('bcb', { lastSuccess: '2026-11-20T14:00:00-03:00', now: '2026-11-22T15:00:00-03:00' }).status).toBe('ok');
});
it('sem ingestão nenhuma é "never"; Siscomex fora do horário comercial nunca atrasa', () => {
  expect(freshness('csv', { lastSuccess: null, now: '2026-11-24T15:00:00-03:00' }).status).toBe('never');
  expect(freshness('siscomex', { lastSuccess: '2026-11-20T10:00:00-03:00', now: '2026-11-22T15:00:00-03:00' }).status).toBe('ok');
  expect(freshness('siscomex', { lastSuccess: '2026-11-24T08:00:00-03:00', now: '2026-11-24T11:00:00-03:00' }).status).toBe('late');
});
