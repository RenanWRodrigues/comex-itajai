import { describe, expect, it } from 'vitest';
import type { Freshness } from './freshness';
import { OPS_WINDOW_MS, opsAlerts, type RunLite } from './opsAlerts';

const NOW = '2026-11-30T14:15:00.000Z';
const minutesAgo = (m: number) => new Date(Date.parse(NOW) - m * 60_000).toISOString();
const run = (status: RunLite['status'], finishedMinAgo: number | null, error: string | null = null): RunLite => ({
  status,
  finished_at: finishedMinAgo === null ? null : minutesAgo(finishedMinAgo),
  error,
});
const fresh = (over: Partial<Freshness> & Pick<Freshness, 'source'>): Freshness => ({ status: 'ok', lastSuccess: null, deadline: null, message: '', ...over });

describe('opsAlerts — 2 falhas seguidas', () => {
  it('avisa quando a 2ª falha seguida acabou de acontecer, com o último erro (já mascarado)', () => {
    const a = opsAlerts({ now: NOW, runs: { bcb: [run('error', 10, 'HTTP 503'), run('error', 70), run('ok', 130)] }, freshness: [] });
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: 'failures', source: 'bcb' });
    expect(a[0]!.subject).toMatch(/Banco Central.*falhou 2 vezes seguidas/);
    expect(a[0]!.text).toMatch(/HTTP 503/);
    expect(a[0]!.text).toMatch(/\/fontes/);
  });

  it('banco novo: duas falhas e nada antes também conta', () => {
    expect(opsAlerts({ now: NOW, runs: { comexstat: [run('error', 5), run('error', 30)] }, freshness: [] })).toHaveLength(1);
  });

  it('não repete: a 2ª falha fora da janela, ou a 3ª seguida, não avisam de novo', () => {
    expect(opsAlerts({ now: NOW, runs: { bcb: [run('error', 61), run('error', 120)] }, freshness: [] })).toEqual([]);
    expect(opsAlerts({ now: NOW, runs: { bcb: [run('error', 10), run('error', 40), run('error', 70)] }, freshness: [] })).toEqual([]);
  });

  it('uma falha só, ou falha seguida de sucesso, não avisa; execução em andamento é ignorada', () => {
    expect(opsAlerts({ now: NOW, runs: { bcb: [run('error', 10), run('ok', 70)] }, freshness: [] })).toEqual([]);
    expect(opsAlerts({ now: NOW, runs: { bcb: [run('ok', 10), run('error', 70), run('error', 90)] }, freshness: [] })).toEqual([]);
    expect(opsAlerts({ now: NOW, runs: { bcb: [run('running', null), run('error', 10), run('error', 40)] }, freshness: [] })).toHaveLength(1);
    expect(opsAlerts({ now: NOW, runs: { bcb: [] }, freshness: [] })).toEqual([]);
  });

  it('erro sem mensagem gravada', () => {
    expect(opsAlerts({ now: NOW, runs: { siscomex: [run('error', 10), run('error', 40)] }, freshness: [] })[0]!.text).toMatch(/sem mensagem/);
  });
});

describe('opsAlerts — fonte passou do SLA', () => {
  it('avisa uma vez, quando o prazo venceu dentro da janela', () => {
    const late = fresh({ source: 'comexstat', status: 'late', deadline: minutesAgo(20), lastSuccess: '2026-10-21T10:00:00.000Z', message: 'Comex Stat: última ingestão…' });
    const a = opsAlerts({ now: NOW, runs: {}, freshness: [late] });
    expect(a).toEqual([expect.objectContaining({ kind: 'sla', source: 'comexstat' })]);
    expect(a[0]!.subject).toMatch(/Comex Stat.*passou do prazo \(40 dias\)/);
    expect(opsAlerts({ now: NOW, runs: {}, freshness: [{ ...late, deadline: minutesAgo(61) }] })).toEqual([]);
  });

  it('em dia, nunca ingerida ou sem prazo: nada', () => {
    expect(opsAlerts({ now: NOW, runs: {}, freshness: [fresh({ source: 'bcb' }), fresh({ source: 'csv', status: 'never' }), fresh({ source: 'antaq', status: 'late' })] })).toEqual([]);
  });

  it('a janela é configurável (padrão: 1 h, o intervalo do job)', () => {
    expect(OPS_WINDOW_MS).toBe(3_600_000);
    const late = fresh({ source: 'bcb', status: 'late', deadline: minutesAgo(90) });
    expect(opsAlerts({ now: NOW, runs: {}, freshness: [late], windowMs: 2 * OPS_WINDOW_MS })).toHaveLength(1);
  });
});
