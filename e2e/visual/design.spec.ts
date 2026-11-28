import { test, expect } from '@playwright/test';

test('página de design no visual Ylumora', async ({ page }) => {
  await page.goto('/_design?static=1');
  await expect(page).toHaveScreenshot('design-system.png', { fullPage: true, maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css' });
});

test('página de design em 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/_design?static=1');
  await expect(page).toHaveScreenshot('design-system-390.png', { fullPage: true, maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css' });
});
