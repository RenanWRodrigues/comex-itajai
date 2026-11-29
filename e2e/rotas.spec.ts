import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

test.beforeEach(async ({ page }) => {
  await loginAs(page, 'viewer');
});

test('clicar na coluna de um porto filtra a página', async ({ page }) => {
  await page.goto('/rotas?static=1');
  await page.getByRole('button', { name: /Filtrar por Xangai/ }).click(); // botão acessível espelhando a coluna do globo
  await expect(page).toHaveURL(/port=CNSHA/);
  await expect(page.getByRole('table', { name: /Navios atrasados/ })).toContainText('Xangai');
});

test('filtro de porto aparece como botão de limpar e sobrevive ao recarregar', async ({ page }) => {
  await page.goto('/rotas?port=CNSHA');
  await expect(page.getByRole('button', { name: 'Filtrar por Xangai' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Porto: Xangai · limpar/ }).click();
  await expect(page).not.toHaveURL(/port=/);
  await expect(page.getByRole('button', { name: 'Filtrar por Xangai' })).toHaveAttribute('aria-pressed', 'false');
});

test('4 KPIs, globo, matriz, ranking e histograma', async ({ page }) => {
  await page.goto('/rotas');
  await expect(page.locator('[data-kpi]')).toHaveCount(4);
  await expect(page.getByRole('img', { name: /^Todas as rotas a partir de Itajaí/ })).toBeVisible();
  await expect(page.getByRole('table', { name: 'OTD por armador e rota' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Ranking de armadores por pontualidade/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Distribuição do desvio de trânsito/ })).toBeVisible();
});

test('abre sem erros de console', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/rotas', { waitUntil: 'networkidle' });
  await expect(page.locator('[data-kpi]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('/rotas sem violações sérias de acessibilidade (logado)', async ({ page }) => {
  // axe scans the whole dashboard DOM: under a parallel run it can pass 30 s.
  test.setTimeout(60_000);
  await page.goto('/rotas?static=1');
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});
