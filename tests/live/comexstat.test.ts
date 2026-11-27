// Hits the real Comex Stat API: only via `pnpm test:live` (manual or nightly).
import { it, expect } from 'vitest';
import { filterValues, lastUpdate, queryGeneral } from '@/connectors/comexstat/client';
import { codeByName } from '@/connectors/comexstat/codes';

it('API real responde e bate com o schema', async () => {
  const d = await lastUpdate();
  expect(d).toMatch(/^\d{4}-\d{2}/);
  await expect(
    queryGeneral({
      flow: 'export',
      monthDetail: false,
      period: { from: '2026-01', to: '2026-01' },
      filters: [],
      details: ['country'],
      metrics: ['metricFOB'],
    }),
  ).resolves.toBeDefined();
}, 180_000);

it('códigos que a ingestão descobre continuam lá', async () => {
  const urfs = await filterValues('urf');
  expect(urfs.some((u) => /ITAJAI/i.test(u.text))).toBe(true);
  expect(codeByName(await filterValues('state'), 'Santa Catarina')).toMatch(/^\d+$/);
}, 180_000);
