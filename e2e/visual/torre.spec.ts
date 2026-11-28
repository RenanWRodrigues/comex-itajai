import { test, expect } from '@playwright/test';
import { loginAs } from '../auth';

// Control tower with ?static=1 and the fixed seed (APP_NOW in playwright.config.ts). Baselines only on Linux.
for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`torre de controle em ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await loginAs(page, 'viewer');
    await page.goto('/?static=1', { waitUntil: 'networkidle' });
    await expect(page.locator('[data-integration]').first()).toBeVisible();
    await expect(page).toHaveScreenshot(`torre-${width}.png`, { fullPage: true, maxDiffPixelRatio: 0.02, timeout: 20_000 });
  });
}
