import type { Page } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';

/**
 * Logs in with the development login (provisional until prompt 19: Auth.js) by setting its session cookie directly.
 * No navigation: going through /api/dev/login redirected to "/", a heavy dashboard, and the test's next goto aborted
 * that load. The cookie is what /api/dev/login sets (httpOnly, lax, path "/").
 */
export async function loginAs(page: Page, role: 'admin' | 'viewer'): Promise<void> {
  await page.context().addCookies([{ name: 'comex_dev_user', value: role, url: BASE_URL, httpOnly: true, sameSite: 'Lax' }]);
}
