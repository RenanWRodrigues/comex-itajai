import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';
import { ROUTES } from './routes';

// Every page, desktop and mobile (both Playwright projects run this file). ?static=1 freezes the 3D loops: axe runs
// on the main thread, and spinning canvases starved it into timeouts. The DOM checked (names, roles, contrast) is
// the same. Interaction states have their own axe checks: /prazos with the Gantt open (prazos.spec.ts) and
// /admin/importar with a file preview (importar.spec.ts).

async function expectNoSeriousViolations(page: Page) {
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test.describe('sem sessão', () => {
  // Anonymous: the dashboards redirect to /login, so this also checks the login page as people first see it.
  for (const path of ROUTES) {
    test(`${path} sem violações sérias de acessibilidade`, async ({ page }) => {
      await page.goto(`${path}?static=1`);
      await expectNoSeriousViolations(page);
    });
  }
});

/** Logged-in pages: [path, role, element that proves the page finished rendering its data]. */
const LOGGED_IN: readonly [string, 'viewer' | 'admin', string][] = [
  ['/', 'viewer', '[data-integration]'],
  ['/brasil', 'viewer', 'main h1'],
  ['/porto', 'viewer', 'main h1'],
  ['/rotas', 'viewer', 'main h1'],
  ['/prazos', 'viewer', 'main h1'],
  ['/demurrage', 'viewer', 'main h1'],
  ['/fontes', 'admin', '[data-source="bcb"]'],
  ['/admin/importar', 'admin', 'input[type=file]'],
];

test.describe('logado', () => {
  for (const [path, role, ready] of LOGGED_IN) {
    test(`${path} sem violações sérias de acessibilidade (logado)`, async ({ page }) => {
      // axe scans the whole dashboard DOM: under a parallel run it can pass 30 s.
      test.setTimeout(60_000);
      await loginAs(page, role);
      await page.goto(`${path}?static=1`);
      await expect(page.locator(ready).first()).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('status').filter({ hasText: 'Atualizando' })).toHaveCount(0, { timeout: 15_000 });
      await expectNoSeriousViolations(page);
    });
  }
});
