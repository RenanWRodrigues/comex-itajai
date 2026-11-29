import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAs } from './auth';

test.beforeEach(async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/demurrage');
});

test('alternar Detention muda as barras 3D e o total', async ({ page }) => {
  const bars = page.getByTestId('dd-bars');
  const before = await bars.getAttribute('data-total');
  await page.getByRole('group', { name: 'Segmento' }).getByRole('button', { name: 'Detention' }).click();
  await expect(bars).toHaveAttribute('data-kind', 'detention');
  await expect(bars).not.toHaveAttribute('data-total', before!);
  await expect(page.getByRole('img', { name: /^Detention por armador e mês/ })).toBeVisible();
});

test('baixa CSV de alertas com cabeçalho em pt-BR', async ({ page }) => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Baixar alertas/ }).click()]);
  expect(dl.suggestedFilename()).toMatch(/alertas-free-time-\d{4}-\d{2}-\d{2}\.csv/);
  const path = await dl.path();
  const { readFile } = await import('node:fs/promises');
  const text = (await readFile(path!, 'utf8')).replace(/^﻿/, '');
  expect(text.split('\r\n')[0]).toBe('Contêiner;Embarque;Armador;Terminal;Segmento;Dias de free time restantes;Situação;Dias excedentes;Custo acumulado;Custo do próximo dia;Moeda');
});

test('fatura divergente aparece destacada', async ({ page }) => {
  const row = page.locator('tr[data-divergent="true"]').first();
  await expect(row).toBeVisible();
  await expect(row).toContainText('divergente');
});

test('simulador: mais free time não aumenta o custo', async ({ page }) => {
  const result = page.getByTestId('sim-result');
  const value = async (label: string) => (await result.locator('div', { hasText: label }).locator('dd').innerText()).trim();
  const before = await value('Com o free time simulado');
  const dem = page.getByLabel('Free time de demurrage (dias)');
  await dem.fill('30');
  await page.getByLabel('Free time de detention (dias)').fill('30');
  await expect.poll(() => value('Com o free time simulado')).not.toBe(before);
  const parse = (s: string) => Number(s.replace(/[^\d,]/g, '').replace(',', '.')) * (/mil/.test(s) ? 1000 : 1);
  expect(parse(await value('Com o free time simulado'))).toBeLessThanOrEqual(parse(before));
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

test('/demurrage sem violações sérias de acessibilidade (logado)', async ({ page }) => {
  // axe scans the whole dashboard DOM: under a parallel run it can pass 30 s.
  test.setTimeout(60_000);
  await page.goto('/demurrage?static=1');
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});
