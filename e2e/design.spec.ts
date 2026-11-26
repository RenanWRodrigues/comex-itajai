import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/_design');
});

test('fundo espacial fica atrás do conteúdo e desenha estrelas', async ({ page }) => {
  const sky = page.getByTestId('sky');
  await expect(sky).toHaveCSS('position', 'fixed');
  // Stars are painted after hydration, so wait for them instead of reading the canvas once.
  const litPixels = () =>
    sky.locator('canvas').evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
      return n;
    });
  await expect.poll(litPixels).toBeGreaterThan(100);
});

test('filtros trocam o estado pelo teclado', async ({ page }) => {
  const imp = page.getByRole('group', { name: 'Fluxo' }).getByRole('button', { name: 'Importação' });
  await imp.focus();
  await page.keyboard.press('Enter');
  await expect(imp).toHaveAttribute('aria-pressed', 'true');
});

test('alvos de toque têm pelo menos 44 px', async ({ page }) => {
  const heights = await page
    .locator('button, select')
    .evaluateAll((els) =>
      els
        // Playwright's CSS pierces shadow roots: skip Next's dev-only tools (issues badge), absent in production.
        .filter((e) => !(e.getRootNode() instanceof ShadowRoot))
        .map((e) => e.getBoundingClientRect().height),
    );
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
});

test('nada alarga a página em 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('tabela vira blocos empilhados abaixo de 600 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const cell = page.getByRole('table', { name: 'Desempenho por rota' }).locator('td').first();
  await expect(cell).toHaveCSS('display', 'flex');
});
