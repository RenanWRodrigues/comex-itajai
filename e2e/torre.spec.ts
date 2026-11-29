import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

test.beforeEach(async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/');
});

test('mostra os 8 KPIs e o título-achado coerente com o OTIF', async ({ page }) => {
  await expect(page.locator('[data-kpi]')).toHaveCount(8);
  const otif = await page.locator('[data-kpi="otif"] [data-value]').innerText();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(otif);
});

test('filtro de importação recalcula KPIs e esconde exportação', async ({ page }) => {
  const before = await page.locator('[data-kpi="otd"] [data-value]').innerText();
  await page.getByRole('button', { name: 'Importação' }).click();
  await expect(page).toHaveURL(/flow=import/);
  await expect(page.locator('[data-kpi="otd"] [data-value]')).not.toHaveText(before);
});

test('alertas ficam vazios com mensagem na exportação', async ({ page }) => {
  await page.getByRole('button', { name: 'Exportação' }).click();
  await expect(page.getByText(/valem para a importação/)).toBeVisible();
});

test('globo e barras 3D renderizam e têm tabela equivalente', async ({ page }) => {
  await expect(page.getByRole('img', { name: /Rotas marítimas de Itajaí/ })).toBeVisible();
  await expect(page.getByRole('table', { name: /Desempenho por rota/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Demurrage e detention por armador e mês/ })).toBeVisible();
  await page.getByText('Valores em tabela (US$ mil)').click();
  await expect(page.getByRole('table', { name: /Demurrage e detention por armador e mês/ })).toBeVisible();
});

test('pausar interrompe a rotação', async ({ page }) => {
  await page.getByRole('button', { name: 'Pausar' }).first().click();
  await expect(page.getByRole('button', { name: 'Girar' }).first()).toBeVisible();
});

test('filtros ficam na URL e sobrevivem ao recarregar', async ({ page }) => {
  await page.getByRole('button', { name: '30 dias' }).click();
  const carrier = page.getByRole('search', { name: 'Filtros' }).locator('select');
  await carrier.selectOption({ label: 'Armador A' });
  await expect(page).toHaveURL(/period=30/);
  await expect(page).toHaveURL(/carrier=A/);
  await expect(page.getByText('Nos últimos 30 dias, com o Armador A.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('group', { name: 'Período' }).getByRole('button', { name: '30 dias' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('search', { name: 'Filtros' }).locator('select')).toHaveValue('A');
});

test('integrações mostram o estado vindo de /api/health', async ({ page }) => {
  await expect(page.locator('[data-integration]')).toHaveCount(5);
  await expect(page.locator('[data-integration="antaq"]')).toContainText('fora do ar');
});

test('filtrar não recria o canvas 3D', async ({ page }) => {
  await page.locator('[data-testid="globe"] canvas').evaluate((c) => c.setAttribute('data-probe', '1'));
  await page.getByRole('button', { name: 'Importação' }).click();
  await expect(page).toHaveURL(/flow=import/);
  await expect(page.getByRole('status').filter({ hasText: 'Atualizando' })).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('[data-testid="globe"] canvas[data-probe="1"]')).toHaveCount(1);
});

test('sem violações sérias de acessibilidade (logado)', async ({ page }) => {
  // axe scans the whole dashboard DOM: under a parallel run it can pass 30 s.
  test.setTimeout(60_000);
  await page.goto('/?static=1');
  await expect(page.locator('[data-integration]').first()).toBeVisible();
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});

test('sem sessão mostra o convite para entrar e o login de desenvolvimento volta aos filtros', async ({ browser }) => {
  // New context: two full renders of the tower (sign-in card, then the dashboard after the redirect).
  test.setTimeout(90_000);
  const page = await (await browser.newContext()).newPage();
  await page.goto('/?flow=import');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entre para ver a torre de controle');
  await page.getByRole('link', { name: 'Entrar como leitor' }).click();
  await expect(page).toHaveURL(/\/\?flow=import$/);
  await expect(page.locator('[data-kpi]')).toHaveCount(8, { timeout: 15_000 });
  await expect(page.getByRole('group', { name: 'Fluxo' }).getByRole('button', { name: 'Importação' })).toHaveAttribute('aria-pressed', 'true');
});
