/**
 * Operations alerts for the Teams channel (prompt 21): a source whose ingestion failed twice in a row, or whose last
 * success is past its SLA (domain/freshness.ts). Pure and stateless: `pnpm job:ops` runs every hour and each alert
 * fires only when its trigger — the 2nd consecutive failure, or the SLA deadline — falls in the last `windowMs`
 * (the job interval). So one alert per incident; a 3rd failure or a source that stays late does not repeat it, and
 * /fontes remains the place to follow the incident (docs/RUNBOOK.md §1).
 */
import { SLA, SOURCE_NAME, type Freshness, type FreshSource } from './freshness';
import type { Instant } from './types';

export const OPS_WINDOW_MS = 60 * 60 * 1000;

export type RunLite = { status: 'running' | 'ok' | 'error'; finished_at: Instant | null; error: string | null };
export type OpsAlert = { kind: 'failures' | 'sla'; source: string; subject: string; text: string };

const nameOf = (s: string) => SOURCE_NAME[s as FreshSource] ?? s;

const inWindow = (at: Instant | null, now: number, windowMs: number): boolean => {
  if (!at) return false;
  const t = Date.parse(at);
  return t <= now && t > now - windowMs;
};

export function opsAlerts(input: {
  now: Instant;
  /** Most recent runs of each source, newest first (3 are enough). */
  runs: Partial<Record<string, readonly RunLite[]>>;
  freshness: readonly Freshness[];
  windowMs?: number;
}): OpsAlert[] {
  const now = Date.parse(input.now);
  const windowMs = input.windowMs ?? OPS_WINDOW_MS;
  const out: OpsAlert[] = [];

  for (const [source, runs = []] of Object.entries(input.runs)) {
    const done = runs.filter((r) => r.status !== 'running');
    const [last, prev, before] = done;
    // Exactly two in a row: the streak just reached 2 (a 3rd failure would have alerted already, at the 2nd).
    if (last?.status === 'error' && prev?.status === 'error' && before?.status !== 'error' && inWindow(last.finished_at, now, windowMs)) {
      out.push({
        kind: 'failures',
        source,
        subject: `${nameOf(source)}: a ingestão falhou 2 vezes seguidas`,
        text: `Último erro: ${last.error ?? 'sem mensagem gravada'}\n\nVeja /fontes e o RUNBOOK (seção 1) para classificar e rodar de novo.`,
      });
    }
  }

  for (const f of input.freshness) {
    if (f.status !== 'late' || !inWindow(f.deadline, now, windowMs)) continue;
    out.push({
      kind: 'sla',
      source: f.source,
      subject: `${nameOf(f.source)}: passou do prazo (${SLA[f.source].label})`,
      text: `${f.message}\n\nVeja /fontes e o RUNBOOK (seção 1).`,
    });
  }
  return out;
}
