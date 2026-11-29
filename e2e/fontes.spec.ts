import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

test('mostra fonte atrasada em rosa com o SLA', async ({ page }) => {
  await loginAs(page, 'admin');
  const seed = await page.request.post('/api/dev/fixtures?name=bcb-atrasado');
  expect(seed.ok()).toBe(true);
  await page.goto('/fontes');
  const bcb = page.locator('[data-source="bcb"]');
  await expect(bcb).toHaveAttribute('data-status', 'late');
  await expect(bcb).toContainText('atrasada');
  await expect(page.getByText('SLA 1 dia útil').first()).toBeVisible();
  await expect(bcb.getByText('atrasada')).toHaveCSS('color', 'rgb(255, 122, 180)'); // --bad-ink (pink)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('atrasada');
});

test('ANTAQ explica por que está sem dados; Siscomex desligado', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/fontes');
  await expect(page.locator('[data-source="antaq"]')).toContainText('fora do ar desde 23/06/2026');
  await expect(page.locator('[data-source="siscomex"]')).toContainText('Desligado');
});

test('rodar agora: só admin vê; sem token configurado explica em vez de falhar', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/fontes');
  await expect(page.getByRole('button', { name: /Rodar agora/ })).toHaveCount(0);
  await loginAs(page, 'admin');
  await page.goto('/fontes');
  await page.getByRole('button', { name: 'Rodar agora: Banco Central (PTAX)' }).click();
  await expect(page.locator('[data-source="bcb"]').getByRole('status')).toContainText('não configurado');
});

test('/fontes sem violações sérias de acessibilidade (logado)', async ({ page }) => {
  test.setTimeout(60_000);
  await loginAs(page, 'admin');
  await page.goto('/fontes?static=1');
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});
