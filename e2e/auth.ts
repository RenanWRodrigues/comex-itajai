import type { Page } from '@playwright/test';

/**
 * Logs in as `role` with a REAL Auth.js database session created directly in the test server's database
 * (/api/dev/login, development only). Uses the page's request context, so the session cookie lands in the browser
 * context without navigating (navigating there redirected to a heavy dashboard the next goto would abort).
 */
export async function loginAs(page: Page, role: 'admin' | 'viewer'): Promise<void> {
  const res = await page.request.get(`/api/dev/login?role=${role}&next=/api/health`, { maxRedirects: 0 });
  if (res.status() !== 307 && res.status() !== 302) throw new Error(`Login de desenvolvimento falhou: HTTP ${res.status()}`);
}
