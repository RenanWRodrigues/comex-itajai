import { mean, ratio } from '../stats';
import { elapsedDays, inPeriod } from '../time';
import type { Channel, DeclarationRow, KpiMeta, KpiOpts, KpiResult } from '../types';

export const meta = {
  id: 'channel_mix',
  name: 'Canais',
  unit: 'pct',
  better: 'higher',
  target: null,
  refDate: 'registered_at',
  input: 'declarations',
} as const satisfies KpiMeta;

export const CHANNELS = ['verde', 'amarelo', 'vermelho', 'cinza'] as const satisfies readonly Channel[];

export type ChannelStat = {
  count: number;
  share: number | null;
  /** Mean released − registered (days) of the channel's released declarations. */
  clearance_days: number | null;
  clearance_n: number;
};

/**
 * Count and share per channel of the declarations registered in the period, plus the mean clearance time per
 * channel. `value` = share of the green channel.
 */
export function compute(
  rows: readonly DeclarationRow[],
  opts: KpiOpts,
): KpiResult<{ channels: Record<Channel, ChannelStat> }> {
  const base = rows.filter((r) => r.channel !== null && inPeriod(r.registered_at, opts.from, opts.to));
  const stat = (c: Channel): ChannelStat => {
    const of = base.filter((r) => r.channel === c);
    const days = of
      .filter((r) => r.released_at !== null)
      .map((r) => elapsedDays(r.registered_at!, r.released_at!))
      .filter((d) => d >= 0);
    return { count: of.length, share: ratio(of.length, base.length), clearance_days: mean(days), clearance_n: days.length };
  };
  const channels = { verde: stat('verde'), amarelo: stat('amarelo'), vermelho: stat('vermelho'), cinza: stat('cinza') };
  return { value: channels.verde.share, n: base.length, detail: { channels } };
}
