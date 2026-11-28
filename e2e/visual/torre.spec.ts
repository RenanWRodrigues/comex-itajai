import { test, expect, type Page } from '@playwright/test';
import { loginAs } from '../auth';

/**
 * Opens the tower and waits for the client components (the integrations card fetches /api/health after hydration).
 * On the cold `next dev` in Docker the first load sometimes never hydrates while the server is still compiling
 * (network goes idle with the card still "Consultando"): one reload fixes it. Warm servers never need it.
 */
async function openHydrated(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'networkidle' });
  const card = page.locator('[data-integration]').first();
  try {
    await expect(card).toBeVisible({ timeout: 20_000 });
  } catch {
    await page.reload({ waitUntil: 'networkidle' });
    await expect(card).toBeVisible({ timeout: 30_000 });
  }
}

// Control tower with ?static=1 and the fixed seed (APP_NOW in playwright.config.ts). Baselines only on Linux.
for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`torre de controle em ${width} px`, async ({ page }) => {
    // Full-page dashboard: navigation + data + a stable screenshot can pass 30 s on a cold `next dev`.
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await loginAs(page, 'viewer');
    await openHydrated(page, '/?static=1');
    await expect(page).toHaveScreenshot(`torre-${width}.png`, { fullPage: true, maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css', timeout: 20_000 });
  });
}
