import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

test.beforeEach(async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/prazos?static=1');
});

test('selecionar embarque abre o Gantt com a etapa atrasada destacada', async ({ page }) => {
  const first = page.getByRole('region', { name: 'Maiores lead times' }).getByRole('button').first();
  const booking = (await first.innerText()).trim();
  await first.click();
  await expect(page).toHaveURL(new RegExp(`embarque=${booking}`));
  const gantt = page.getByRole('img', { name: new RegExp(`^Etapas do embarque ${booking}`) });
  await expect(gantt).toBeVisible();
  await expect(gantt).toHaveAccessibleName(/Estourou: /);
  await expect(page.locator('[data-late="true"]').first()).toBeAttached();
});

test('superfície 3D tem tabela equivalente acessível', async ({ page }) => {
  await expect(page.getByRole('img', { name: /^Superfície de dias médios por etapa e semana/ })).toBeVisible();
  const table = page.getByRole('table', { name: /Etapas por semana/ });
  await expect(table).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(9); // header + 8 stages
});

test('5 KPIs e o embarque escolhido sobrevive ao recarregar', async ({ page }) => {
  await expect(page.locator('[data-kpi]')).toHaveCount(5);
  await page.getByRole('region', { name: 'Maiores lead times' }).getByRole('button').nth(1).click();
  await expect(page).toHaveURL(/embarque=/);
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Embarque / })).toBeVisible();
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

test('/prazos sem violações sérias de acessibilidade (logado)', async ({ page }) => {
  // axe scans the whole dashboard DOM: under a parallel run it can pass 30 s.
  test.setTimeout(60_000);
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});
