import { test, expect } from '@playwright/test';
import { loginAs } from './auth';

test('home abre sem erros de console', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await loginAs(page, 'viewer');
  await page.goto('/');
  await expect(page.getByText('Comex Marítimo · Itajaí–Navegantes')).toBeVisible();
  await expect(page.locator('[data-integration]').first()).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});
