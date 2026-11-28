/**
 * Alert channels (prompt 12), configured only by server environment variables:
 * - e-mail via Resend: RESEND_API_KEY, ALERT_EMAIL_FROM, ALERT_EMAIL_TO (comma-separated);
 * - Microsoft Teams: TEAMS_WEBHOOK_URL (incoming webhook; plain-text payload).
 * Without any of them there is no channel and the alert job only logs. Keys and URLs are never logged.
 */
import { createClient } from '@/lib/http/client';
import { HttpError } from '@/lib/http/errors';
import { createLogger, type Logger } from '@/lib/log';

export type AlertMessage = { subject: string; text: string };
export type Notifier = { channel: string; send: (m: AlertMessage) => Promise<void> };

const RETRY = { max: 3, minDelayMs: 5_000, on: [429, 500, 502, 503, 504, 'timeout', 'network'] as const };

export function createNotifiers(env: Record<string, string | undefined> = process.env, log?: Logger): Notifier[] {
  const out: Notifier[] = [];
  const key = env.RESEND_API_KEY?.trim();
  const from = env.ALERT_EMAIL_FROM?.trim();
  const to = (env.ALERT_EMAIL_TO ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (key && from && to.length) {
    const http = createClient({ baseUrl: 'https://api.resend.com', timeoutMs: 20_000, retry: { ...RETRY, on: [...RETRY.on] }, ...(log ? { log } : {}) });
    out.push({
      channel: 'email',
      send: async (m) => {
        await http.post('/emails', { json: { from, to, subject: m.subject, text: m.text }, headers: { Authorization: `Bearer ${key}` } });
      },
    });
  }
  const teams = env.TEAMS_WEBHOOK_URL?.trim();
  if (teams) {
    if (!/^https:\/\//.test(teams)) throw new Error('TEAMS_WEBHOOK_URL deve usar https://.');
    // The webhook URL carries its secret in the PATH: this client never logs, and errors never quote the URL.
    const http = createClient({ baseUrl: teams, timeoutMs: 20_000, retry: { ...RETRY, on: [...RETRY.on] }, log: createLogger({ level: 'silent' }) });
    out.push({
      channel: 'teams',
      send: async (m) => {
        try {
          await http.post(teams, { json: { text: `**${m.subject}**\n\n${m.text}` } });
        } catch (e) {
          throw new Error(e instanceof HttpError ? `Teams respondeu HTTP ${e.status}.` : 'Falha ao enviar ao Teams.');
        }
      },
    });
  }
  return out;
}
