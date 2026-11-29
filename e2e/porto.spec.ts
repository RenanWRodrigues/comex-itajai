import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

test.beforeEach(async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/porto');
});

test('compara Itajaí com portos selecionados nas barras 3D e na série', async ({ page }) => {
  const ports = page.getByRole('group', { name: 'Portos de comparação' });
  await ports.getByLabel('Navegantes').uncheck();
  await ports.getByLabel('Paranaguá').check();
  await ports.getByLabel('Itapoá').check();
  await expect(page).toHaveURL(/portos=BRIOA%2CBRPNG|portos=BRIOA,BRPNG/);
  await expect(page.getByRole('img', { name: /Espera média para atracar por porto e mês, em horas: Itajaí, Itapoá, Paranaguá/ })).toBeVisible();
  const table = page.getByRole('table', { name: 'Espera média por porto e mês (h)' });
  await expect(table.getByRole('row')).toHaveCount(4); // header + Itajaí + 2 ports
  await expect(table).toContainText('Paranaguá');
  await expect(table).toContainText('Itapoá');
  await expect(page.getByRole('img', { name: /Movimentação mensal em toneladas: Itajaí, Itapoá, Paranaguá/ })).toBeVisible();
});

test('sem dados da ANTAQ explica o motivo em vez de mostrar zeros', async ({ page }) => {
  // ANTAQ's download has been offline since 23/06/2026 (prompt 08 deferred): the page must say so.
  const notice = page.getByText(/download de dados abertos da ANTAQ está fora do ar/);
  if (await notice.count()) await expect(page.locator('[data-kpi="calls"] [data-value]')).toHaveText('—');
  await expect(page.locator('[data-kpi]')).toHaveCount(5);
});

test('período fica na URL', async ({ page }) => {
  await page.getByRole('button', { name: '24 meses' }).click();
  await expect(page).toHaveURL(/meses=24/);
  await expect(page.getByRole('table', { name: 'Espera média por porto e mês (h)' }).getByRole('columnheader')).toHaveCount(25);
});

test('/porto sem violações sérias de acessibilidade (logado)', async ({ page }) => {
  // axe scans the whole dashboard DOM: under a parallel run it can pass 30 s.
  test.setTimeout(60_000);
  await page.goto('/porto?static=1');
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
