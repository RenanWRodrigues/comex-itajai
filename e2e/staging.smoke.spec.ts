import { test, expect } from '@playwright/test';
import { loginAs } from './auth';

/**
 * Post-deploy smoke (prompt 21): runs against a deployed URL (`pnpm test:smoke`, workflow deploy-smoke.yml) with
 * PLAYWRIGHT_BASE_URL and SMOKE_SESSION_TOKEN; never against `next dev` (whose simulated data shows "exemplo").
 */
test.beforeAll(() => {
  if (!process.env.PLAYWRIGHT_BASE_URL) throw new Error('Smoke só contra um deploy: defina PLAYWRIGHT_BASE_URL (e SMOKE_SESSION_TOKEN).');
});

test('health ok e torre carrega com dados reais', async ({ page, request }) => {
  expect((await request.get('/api/health')).ok()).toBe(true);
  await loginAs(page, 'viewer');
  await page.goto('/');
  await expect(page.locator('[data-kpi]').first()).toBeVisible();
  await expect(page.getByText('exemplo')).toHaveCount(0);
});

test('login de desenvolvimento não existe no deploy', async ({ request }) => {
  expect((await request.get('/api/dev/login?role=admin', { maxRedirects: 0 })).status()).toBe(404);
});
