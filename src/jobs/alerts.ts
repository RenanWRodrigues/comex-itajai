/**
 * Free-time alerts (prompt 12; `pnpm job:alerts`, hourly). Open containers whose free days remaining are
 * ≤ ALERT_THRESHOLD (default 3, already exceeded included) are sent, grouped by carrier — one message per carrier
 * and channel — and each container is alerted at most once per local day and channel (alerts_sent). If a send fails,
 * nothing is marked and the next run tries again.
 */
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@/db/client';
import { containersRepo } from '@/db/repos/containers';
import { referenceRepo } from '@/db/repos/reference';
import { alerts_sent } from '@/db/schema';
import { computeContainerDD, DEFAULT_RISK_THRESHOLD, tieredCost } from '@/domain/demurrage';
import { fmtBrl, fmtUsd } from '@/domain/format';
import { localDate } from '@/domain/time';
import type { Instant } from '@/domain/types';
import { createLogger, type Logger } from '@/lib/log';
import { createNotifiers, type AlertMessage, type Notifier } from './notify';

export const ALERT_KIND = 'free_time';

export function alertThreshold(env: Record<string, string | undefined> = process.env): number {
  const r = z.coerce.number().int().min(0).max(30).safeParse(env.ALERT_THRESHOLD ?? String(DEFAULT_RISK_THRESHOLD));
  if (!r.success) throw new Error('ALERT_THRESHOLD deve ser um número inteiro de dias entre 0 e 30.');
  return r.data;
}

export type RunAlertsOpts = {
  now?: Instant;
  /** One channel, for tests or ad-hoc use (channel name `opts.channel`, default "email"). */
  notify?: (m: AlertMessage) => Promise<void>;
  channel?: string;
  /** Channels; default: from the environment (notify.ts). */
  notifiers?: Notifier[];
  threshold?: number;
  log?: Logger;
};

export type AlertsResult = { atRisk: number; messages: number; failed: number };

type AtRisk = { container_no: string; carrier_id: string | null; terminal_id: string | null; remaining: number; nextDayCents: number; currency: string };

const money = (cents: number, currency: string) => (currency === 'BRL' ? fmtBrl(cents / 100) : currency === 'USD' ? fmtUsd(cents / 100) : `${currency} ${(cents / 100).toFixed(2)}`);

export function alertMessage(carrier: string, items: readonly AtRisk[], today: string): AlertMessage {
  const exceeded = items.filter((i) => i.remaining < 0).length;
  const lines = [...items]
    .sort((a, b) => a.remaining - b.remaining || a.container_no.localeCompare(b.container_no))
    .map((i) => {
      const left = i.remaining < 0 ? `excedido há ${-i.remaining} dia(s)` : i.remaining === 0 ? 'último dia de free time' : `${i.remaining} dia(s) de free time`;
      return `• ${i.container_no} · ${i.terminal_id ? `Terminal ${i.terminal_id}` : 'terminal não informado'} · ${left} · próximo dia ${money(i.nextDayCents, i.currency)}`;
    });
  return {
    subject: `Free time: ${items.length} contêiner(es) do ${carrier} em risco${exceeded ? ` (${exceeded} já excedido(s))` : ''}`,
    text: [`Contêineres de importação com free time no limite em ${today.split('-').reverse().join('/')}:`, ...lines, '', 'Painel: /demurrage'].join('\n'),
  };
}

export async function runAlerts(db: Db, opts: RunAlertsOpts = {}): Promise<AlertsResult> {
  const now = opts.now ?? new Date().toISOString();
  const today = localDate(now);
  const log = (opts.log ?? createLogger()).child({ component: 'alerts' });
  const threshold = opts.threshold ?? alertThreshold();
  const notifiers = opts.notifiers ?? (opts.notify ? [{ channel: opts.channel ?? 'email', send: opts.notify }] : createNotifiers(process.env, log));

  const carriers = new Map((await referenceRepo(db).carriers()).map((c) => [c.id, c.name]));
  const atRisk: AtRisk[] = [];
  for (const c of await containersRepo(db).open()) {
    const dd = computeContainerDD(c, { today: now, threshold });
    if (!dd.atRisk || dd.remaining === null) continue;
    const ticking = dd.billed.find((s) => s.open) ?? dd.billed[0]!;
    atRisk.push({
      container_no: c.container_no,
      carrier_id: c.carrier_id,
      terminal_id: c.terminal_id,
      remaining: dd.remaining,
      nextDayCents: tieredCost(ticking.excess + 1, c.tariff_tiers) - tieredCost(ticking.excess, c.tariff_tiers),
      currency: dd.currency,
    });
  }
  if (!notifiers.length) {
    log.warn('alerts.no_channel', { at_risk: atRisk.length });
    return { atRisk: atRisk.length, messages: 0, failed: 0 };
  }

  let messages = 0;
  let failed = 0;
  for (const n of notifiers) {
    const already = new Set(
      (
        await db
          .select({ no: alerts_sent.container_no })
          .from(alerts_sent)
          .where(and(eq(alerts_sent.kind, ALERT_KIND), eq(alerts_sent.channel, n.channel), eq(alerts_sent.sent_on, today)))
      ).map((r) => r.no),
    );
    const byCarrier = new Map<string, AtRisk[]>();
    for (const a of atRisk) {
      if (already.has(a.container_no)) continue;
      const k = a.carrier_id ?? '—';
      byCarrier.set(k, [...(byCarrier.get(k) ?? []), a]);
    }
    for (const [carrierId, items] of [...byCarrier].sort(([a], [b]) => a.localeCompare(b))) {
      const name = carriers.get(carrierId) ?? (carrierId === '—' ? 'armador não informado' : `armador ${carrierId}`);
      try {
        await n.send(alertMessage(name, items, today));
        await db
          .insert(alerts_sent)
          .values(items.map((i) => ({ container_no: i.container_no, kind: ALERT_KIND, channel: n.channel, sent_on: today, sent_at: new Date(now), remaining_days: i.remaining })))
          .onConflictDoNothing();
        messages++;
      } catch (e) {
        failed++;
        log.error('alerts.send_failed', { channel: n.channel, carrier: carrierId, error: e as Error });
      }
    }
  }
  log.info('alerts.done', { at_risk: atRisk.length, messages, failed });
  return { atRisk: atRisk.length, messages, failed };
}
