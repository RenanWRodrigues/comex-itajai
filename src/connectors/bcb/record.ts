/**
 * Fixtures of the Banco Central APIs (`pnpm fixtures:record --source=bcb`). Public data: no anonymisation.
 * The week of 19–24/11/2026 includes the 20/11 national holiday (no quote that day).
 */
import type { RecordPlan } from '@/lib/fixtures/recorder';
import { OLINDA_BASE_URL, SGS_BASE_URL } from './client';
import { olindaDate } from './ptax';
import { sgsDate } from './sgs';

async function raw(url: string): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 2_000));
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'ylumora-comex/0.1' }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${new URL(url).pathname}`);
  return res.json();
}

const range = (from: string, to: string) =>
  `@dataInicial=${encodeURIComponent(olindaDate(from))}&@dataFinalCotacao=${encodeURIComponent(olindaDate(to))}&$format=json`;

export const plan: RecordPlan = {
  source: 'bcb',
  anonymize: false,
  cases: [
    {
      name: 'ptax-usd',
      fetch: () => raw(`${OLINDA_BASE_URL}/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?${range('2026-11-19', '2026-11-24')}`),
    },
    {
      name: 'ptax-eur',
      fetch: () =>
        raw(
          `${OLINDA_BASE_URL}/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@moeda=${encodeURIComponent("'EUR'")}&${range('2026-11-23', '2026-11-24')}`,
        ),
    },
    {
      name: 'sgs-1',
      fetch: () => raw(`${SGS_BASE_URL}/bcdata.sgs.1/dados?formato=json&dataInicial=${sgsDate('2026-11-19')}&dataFinal=${sgsDate('2026-11-24')}`),
    },
  ],
};
