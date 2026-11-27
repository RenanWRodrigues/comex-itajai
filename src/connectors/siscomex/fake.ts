/**
 * Simulated Portal Único (SISCOMEX_ENABLED=false, the default — ADR 0004). Implements the same `DuimpPortal` as
 * the real client, so the ingestion runs the same code. Each DUIMP number has a deterministic timeline derived
 * from (seed, number): channel ~85/8/6/1 (as the prompt-05 simulation and docs/KPIS.md), a few hours until the
 * channel, and a clearance time by channel. The situation answered depends on "now", so successive polls see the
 * channel and the clearance happen — like the real Portal. Data is simulated (source 'sim'), numbers are fake.
 */
import { createRng, deriveSeed } from '@/lib/rng';
import type { Channel, LocalDate } from '@/domain/types';
import type { DuimpPortal } from './endpoints';
import type { DuimpConsulta } from './schema';
import type { DuimpRow } from './map';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const CHANNELS: Channel[] = ['verde', 'amarelo', 'vermelho', 'cinza'];
const WEIGHTS: [number, number][] = [[0, 85], [1, 8], [2, 6], [3, 1]];

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export type FakeTimeline = { channel: Channel; channelAt: number; releasedAt: number };

/** Deterministic timeline of one DUIMP registered at `registeredAt` (ms). */
export function fakeTimeline(seed: number, numero: string, registeredAt: number): FakeTimeline {
  const rng = createRng(deriveSeed(seed, fnv(numero)));
  const idx = rng.pick(WEIGHTS);
  const u = rng.next();
  const releaseDays = [0.2 + u * 0.5, 1.5 + u * 2.5, 3.5 + u * 5, 12 + u * 10][idx]!;
  const channelAt = registeredAt + (2 + rng.next() * 6) * HOUR;
  return { channel: CHANNELS[idx]!, channelAt, releasedAt: Math.max(channelAt + HOUR, registeredAt + releaseDays * DAY) };
}

/** Fake but well-formed DUIMP number: AA + "BR" + "9" + 9 digits + check digit (the "9" marks it as simulated). */
export function fakeDuimpNumber(year: number, serial: number): string {
  const body = `${String(year % 100).padStart(2, '0')}BR9${String(serial).padStart(9, '0')}`;
  const digit = [...body.replace('BR', '')].reduce((a, c, i) => a + Number(c) * (i + 2), 0) % 10;
  return `${body}${digit}`;
}

const iso = (ms: number) => new Date(Math.round(ms / 60_000) * 60_000).toISOString();

export type KnownDuimp = { registered_at: string | null; channel: Channel | null; released_at: string | null };

export type FakePortalOpts = {
  seed?: number;
  now: () => number;
  /**
   * What the database already knows (number → state). The fake never contradicts it — a channel or clearance
   * already recorded (e.g. by the prompt-05 seed) stays; only what is still open advances with the clock.
   */
  known?: ReadonlyMap<string, KnownDuimp>;
};

export function createFakePortal(opts: FakePortalOpts): DuimpPortal {
  const seed = opts.seed ?? 20261124;
  const registered = (numero: string): number => {
    const known = opts.known?.get(numero)?.registered_at;
    if (known) return Date.parse(known);
    const rng = createRng(deriveSeed(seed, fnv(`reg:${numero}`)));
    return opts.now() - rng.next() * 30 * DAY;
  };
  return {
    async versaoVigente(numero) {
      return { numero, versao: '1', dataRegistro: iso(registered(numero)) };
    },
    async dadosGerais(numero, versao) {
      const reg = registered(numero);
      const known = opts.known?.get(numero);
      const t = fakeTimeline(seed, numero, reg);
      if (known?.channel) t.channel = known.channel;
      const now = opts.now();
      const hasChannel = !!known?.channel || now >= t.channelAt;
      const cleared = !!known?.released_at || now >= t.releasedAt;
      const consulta: DuimpConsulta = {
        identificacao: { numero, versao, dataRegistro: iso(reg) },
        situacao: {
          situacaoDuimp: cleared ? 'DESEMBARACADA_CARGA_ENTREGUE' : hasChannel && t.channel !== 'verde' ? 'EM_CONFERENCIA_SELECIONADA' : 'REGISTRADA_AGUARDANDO_CANAL',
        },
        resultadoAnaliseRisco: hasChannel ? { canalConsolidado: t.channel.toUpperCase() as 'VERDE' } : {},
      };
      return consulta;
    },
  };
}

/** Standalone simulated declarations (registered over the 180 days before `today`), cut at "now". */
export function fakeDeclarations({ seed = 20261124, n, today = '2026-11-24' }: { seed?: number; n: number; today?: LocalDate }): DuimpRow[] {
  const now = Date.parse(`${today}T12:00:00-03:00`);
  const rng = createRng(deriveSeed(seed, 0x5150));
  return Array.from({ length: n }, (_, i) => {
    const numero = fakeDuimpNumber(Number(today.slice(0, 4)), i + 1);
    const reg = now - rng.next() * 180 * DAY;
    const t = fakeTimeline(seed, numero, reg);
    return {
      number: numero,
      kind: 'DUIMP' as const,
      registered_at: iso(reg),
      channel: now >= t.channelAt ? t.channel : null,
      channel_at: now >= t.channelAt ? iso(t.channelAt) : null,
      released_at: now >= t.releasedAt ? iso(t.releasedAt) : null,
    };
  });
}
