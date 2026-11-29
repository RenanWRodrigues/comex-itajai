import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

test.beforeEach(async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/brasil');
});

test('recorte Itajaí muda o título e o globo', async ({ page }) => {
  await page.getByLabel('Recorte').selectOption('urf-itajai');
  await expect(page).toHaveURL(/recorte=urf-itajai/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Itajaí/);
  await expect(page.getByRole('img', { name: /Parceiros comerciais/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Parceiros comerciais da URF de Itajaí/ })).toBeVisible();
});

test('decomposição preço × volume soma a variação total', async ({ page }) => {
  // Comex Stat data comes from the real ingestion (decision of 28/11/2026): with rows, every row must add up;
  // without them (CI, API offline), the card must say so instead of showing zeros.
  const rows = page.locator('[data-split-row]');
  const n = await rows.count();
  if (n === 0) {
    await expect(page.getByText(/com peso para decompor/)).toBeVisible();
    return;
  }
  for (let i = 0; i < n; i++) {
    const [total, vol, price] = await Promise.all(['total', 'volume', 'price'].map((k) => rows.nth(i).getAttribute(`data-${k}`)));
    expect(Math.abs(Number(total) - Number(vol) - Number(price))).toBeLessThan(1);
  }
});

test('filtros ficam na URL e sobrevivem ao recarregar', async ({ page }) => {
  await page.getByRole('button', { name: 'Exportação' }).click();
  await page.getByLabel('Recorte').selectOption('sc');
  await expect(page).toHaveURL(/flow=export/);
  await expect(page).toHaveURL(/recorte=sc/);
  await page.reload();
  await expect(page.getByLabel('Recorte')).toHaveValue('sc');
  await expect(page.getByRole('group', { name: 'Fluxo' }).getByRole('button', { name: 'Exportação' })).toHaveAttribute('aria-pressed', 'true');
});

test('6 KPIs, globo com resumo e ranking equivalente', async ({ page }) => {
  await expect(page.locator('[data-kpi]')).toHaveCount(6);
  await expect(page.getByRole('img', { name: /Parceiros comerciais do Brasil/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Ranking de países/ })).toBeVisible();
});

test('/brasil sem violações sérias de acessibilidade (logado)', async ({ page }) => {
  // axe scans the whole dashboard DOM: under a parallel run it can pass 30 s.
  test.setTimeout(60_000);
  await page.goto('/brasil?static=1');
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});

test('abre sem erros de console', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('[data-kpi]').first()).toBeVisible();
  expect(errors).toEqual([]);
});
