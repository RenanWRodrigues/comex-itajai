import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

// The e2e server runs with ALLOWED_EMAIL_DOMAINS=empresa.com.br (playwright.config.ts) and no AUTH_RESEND_KEY:
// the magic link goes to the server log instead of an e-mail.

test('sem sessão redireciona para /login', async ({ page }) => {
  await page.goto('/demurrage');
  await expect(page).toHaveURL(/\/login\?next=%2Fdemurrage/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entre com o e-mail da empresa');
});

test('API sem sessão responde 401 em pt-BR', async ({ request }) => {
  const res = await request.get('/api/kpis?ids=otd');
  expect(res.status()).toBe(401);
  expect((await res.json()).error).toMatch(/Faça login/);
  expect((await request.get('/api/health')).status()).toBe(200); // public
});

test('domínio não permitido é recusado', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'E-mail' }).fill('alguem@gmail.com');
  await page.getByRole('button', { name: 'Enviar link de acesso' }).click();
  await expect(page.locator('[data-error="AccessDenied"]')).toContainText('não está autorizado');
  await expect(page).toHaveURL(/error=AccessDenied/);
});

test('domínio permitido recebe o link (sem dizer se o e-mail existe)', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'E-mail' }).fill('ana@empresa.com.br');
  await page.getByRole('button', { name: 'Enviar link de acesso' }).click();
  // Auth.js answers at /api/auth/verify-request and redirects to our page (two hops).
  await expect(page).toHaveURL(/\/login\/verificar/, { timeout: 30_000 });
  await expect(page.getByRole('status').filter({ hasText: 'link de acesso chega em instantes' })).toBeVisible();
});

test('viewer não vê o menu Importar', async ({ page }) => {
  // First visit of the tower in this worker: a full render plus /admin/importar.
  test.setTimeout(60_000);
  await loginAs(page, 'viewer');
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Páginas' });
  await expect(nav.getByRole('link', { name: 'Torre' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Importar' })).toHaveCount(0);
  await page.goto('/admin/importar');
  await expect(page).toHaveURL(/acesso-negado/);
});

test('admin vê Importar; sair encerra a sessão', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/fontes');
  const nav = page.getByRole('navigation', { name: 'Páginas' });
  await expect(nav.getByRole('link', { name: 'Importar' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Fontes' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/rotas');
  await expect(page).toHaveURL(/\/login\?next=%2Frotas/);
});

test('página inexistente mostra o 404 Ylumora', async ({ page }) => {
  await loginAs(page, 'viewer');
  const res = await page.goto('/nao-existe');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página não encontrada');
});

test('/login sem violações sérias de acessibilidade', async ({ page }) => {
  await page.goto('/login?static=1');
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});

test('sem sessão vai para /login e o login de desenvolvimento volta aos filtros', async ({ page }) => {
  // Login page, then a full render of the tower after the redirect.
  test.setTimeout(90_000);
  await page.goto('/?flow=import');
  await expect(page).toHaveURL(/\/login\?next=%2F%3Fflow%3Dimport/);
  await page.getByRole('link', { name: 'Entrar como leitor' }).click();
  await expect(page).toHaveURL(/\/\?flow=import$/);
  await expect(page.locator('[data-kpi]')).toHaveCount(8, { timeout: 15_000 });
  await expect(page.getByRole('group', { name: 'Fluxo' }).getByRole('button', { name: 'Importação' })).toHaveAttribute('aria-pressed', 'true');
});
