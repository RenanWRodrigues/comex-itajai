import { test, expect } from '@playwright/test';

test('home abre sem erros de console', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByText(/Ylumora Comex Itajaí/)).toBeVisible();
  expect(errors).toEqual([]);
});
