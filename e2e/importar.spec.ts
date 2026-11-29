import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

test('admin importa embarques válidos e vê o resumo', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/admin/importar');
  await page.getByLabel('Tipo de arquivo').selectOption('embarques');
  await page.setInputFiles('input[type=file]', 'data/templates/embarques.csv');
  await expect(page.getByText(/0 erros/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Importar' }).click();
  await expect(page.getByText(/linhas importadas/)).toBeVisible();
});

test('usuário sem papel admin não acessa', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/admin/importar');
  await expect(page).toHaveURL(/acesso-negado/);
});

test('sem login vai para /login e volta ao importador depois', async ({ page }) => {
  await page.goto('/admin/importar');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fimportar/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entre com o e-mail da empresa');
});

test('arquivo com erro mostra linha e motivo e só importa as válidas com confirmação', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/admin/importar');
  const csv = [
    'booking_ref;flow;carrier_id;origin_locode;dest_locode;atd;ata',
    'E2E-OK;import;A;CNSHA;BRITJ;01/11/2026 08:00;20/11/2026 08:00',
    'E2E-RUIM;import;A;CNSHA;BRITJ;10/11/2026 08:00;01/11/2026 08:00',
  ].join('\n');
  await page.setInputFiles('input[type=file]', { name: 'erros.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByText(/1 erro\b/)).toBeVisible({ timeout: 20_000 });
  const errors = page.getByRole('region', { name: 'Erros por linha' });
  await expect(errors.getByRole('cell', { name: 'ATA anterior ao ATD' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Importar', exact: true })).toBeDisabled();
  const onlyValid = page.getByRole('button', { name: 'Importar válidas' });
  await expect(onlyValid).toBeDisabled();
  await page.getByLabel(/Importar só as 1 linha válida/).check();
  await onlyValid.click();
  await expect(page.getByText('1 linha importada · 1 linha descartada por erro.')).toBeVisible();
});

test('baixa o modelo do tipo escolhido', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/admin/importar');
  await page.getByLabel('Tipo de arquivo').selectOption('faturas');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Baixar modelo' }).click()]);
  expect(dl.suggestedFilename()).toBe('modelo-faturas.csv');
});

test('/admin/importar sem violações sérias de acessibilidade', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/admin/importar?static=1');
  await page.setInputFiles('input[type=file]', 'data/templates/conteineres.csv');
  await page.getByLabel('Tipo de arquivo').selectOption('conteineres');
  await expect(page.getByText(/linhas válidas/)).toBeVisible();
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});
