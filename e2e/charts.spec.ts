import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/_design?static=1');
});

test('tooltip do LineChart fica dentro da área do gráfico, inclusive perto da borda direita', async ({ page }) => {
  const chart = page.getByRole('img', { name: /^OTD mensal/ });
  const frame = chart.locator('xpath=..');
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  // Last pixels of the plot area (the SVG keeps a 16 px right margin outside it).
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  const tip = frame.getByRole('tooltip', { includeHidden: true });
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('OTD:');
  const t = (await tip.boundingBox())!;
  const f = (await frame.boundingBox())!;
  expect(t.x).toBeGreaterThanOrEqual(f.x - 0.5);
  expect(t.x + t.width).toBeLessThanOrEqual(f.x + f.width + 0.5);
  expect(t.y).toBeGreaterThanOrEqual(f.y - 0.5);
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
});

test('DataTable ordena pelo teclado e anuncia a ordem', async ({ page }) => {
  const table = page.getByRole('table', { name: /Desempenho por rota \(ordenável\)/ });
  const teus = table.getByRole('columnheader', { name: /TEUs/ });
  await expect(teus).toHaveAttribute('aria-sort', 'descending');
  await teus.getByRole('button').focus();
  await page.keyboard.press('Enter');
  await expect(teus).toHaveAttribute('aria-sort', 'ascending');
  await expect(table.getByRole('row').nth(1)).toContainText('Buenos Aires');
});

test('gráficos têm resumo acessível e nada alarga a página em 360 px', async ({ page }) => {
  await expect(page.getByRole('img', { name: /^Onde o prazo é consumido: Trânsito 28,5 dias/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Estourou: Espera, Liberação\./ })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByTestId('charts-demo').scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
