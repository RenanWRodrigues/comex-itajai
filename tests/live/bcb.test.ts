// Hits the real Banco Central APIs: only via `pnpm test:live` (manual or nightly).
import { expect, it } from 'vitest';
import { createBcb, SGS_USD_SELL } from '@/connectors/bcb/client';

const api = createBcb();

it('PTAX do dólar e do euro de uma semana real, uma taxa por dia útil', async () => {
  const usd = await api.ptax('USD', '2026-11-16', '2026-11-24');
  expect(usd.map((r) => r.date)).not.toContain('2026-11-20'); // national holiday
  expect(usd.every((r) => r.sell > 1 && r.sell >= r.buy)).toBe(true);
  const eur = await api.ptax('EUR', '2026-11-23', '2026-11-24');
  expect(eur).toHaveLength(2);
}, 120_000);

it('SGS série 1 é a PTAX de venda', async () => {
  const [usd] = await api.ptax('USD', '2026-11-24', '2026-11-24');
  const [p] = await api.fetchSeries(SGS_USD_SELL, '2026-11-24', '2026-11-24');
  expect(p!.value).toBeCloseTo(usd!.sell, 4);
}, 120_000);
