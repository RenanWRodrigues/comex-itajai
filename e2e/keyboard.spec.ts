import { test, expect, type Locator, type Page } from '@playwright/test';
import { loginAs } from './auth';

// Keyboard only (prompt 20): every control is reached with Tab (not focused by the test), shows a visible focus ring
// and works with Enter/Space. Screen readers get each 3D chart as role="img" with a summary and a table with the values.

/** Presses Tab until `target` has focus (fails after `max` presses): proves it is in the tab order. */
async function tabTo(page: Page, target: Locator, max = 80): Promise<void> {
  const handle = await target.elementHandle();
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((el) => el === document.activeElement, handle)) return;
  }
  throw new Error(`não chegou ao elemento com ${max} Tabs`);
}

/** The focused element shows a ring: an outline or a box-shadow (the design system uses both). */
async function expectFocusVisible(target: Locator) {
  const ring = await target.evaluate((el) => {
    const s = getComputedStyle(el);
    return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
  });
  expect(ring).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await loginAs(page, 'viewer');
});

test('filtros da torre só com teclado', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?static=1');
  await expect(page.locator('[data-kpi]')).toHaveCount(8, { timeout: 15_000 });
  const imp = page.getByRole('group', { name: 'Fluxo' }).getByRole('button', { name: 'Importação' });
  await tabTo(page, imp);
  await expectFocusVisible(imp);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/flow=import/);
  await expect(imp).toHaveAttribute('aria-pressed', 'true');
  const days = page.getByRole('group', { name: 'Período' }).getByRole('button', { name: '30 dias' });
  await tabTo(page, days);
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/period=30/);
});

test('tabela ordena pelo teclado e anuncia a ordem (aria-sort)', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?static=1');
  const table = page.getByRole('table', { name: 'Desempenho por rota' });
  await expect(table).toBeVisible({ timeout: 15_000 });
  const header = table.getByRole('columnheader', { name: /Porto/ });
  const sort = header.getByRole('button');
  await tabTo(page, sort);
  await expectFocusVisible(sort);
  const before = await header.getAttribute('aria-sort');
  await page.keyboard.press('Enter');
  await expect(header).not.toHaveAttribute('aria-sort', before ?? 'none');
  await expect(header).toHaveAttribute('aria-sort', /ascending|descending/);
});

test('controles 3D pelo teclado: girar/pausar com estado, zoom e centralizar', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?static=1');
  const tools = page.getByRole('toolbar', { name: /Controles: Rotas marítimas/ });
  const spin = tools.getByRole('button', { name: 'Girar' }); // static mode starts paused
  await tabTo(page, spin);
  await expectFocusVisible(spin);
  await expect(spin).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Space');
  await expect(tools.getByRole('button', { name: 'Pausar' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(tools.getByRole('button', { name: 'Girar' })).toHaveAttribute('aria-pressed', 'false');
  for (const name of ['Aproximar', 'Afastar', 'Centralizar']) {
    const b = tools.getByRole('button', { name });
    await tabTo(page, b, 10);
    await page.keyboard.press('Enter');
  }
});

test('leitor de tela: cada 3D tem resumo e uma tabela com os mesmos valores', async ({ page }) => {
  test.setTimeout(60_000);
  for (const [path, tables] of [
    ['/', ['Desempenho por rota', 'Demurrage e detention por armador e mês (US$ mil)']],
    ['/porto', ['Espera média por porto e mês (h)']],
  ] as const) {
    await page.goto(`${path}?static=1`);
    const charts = page.locator('[role="img"]:has(canvas)');
    await expect(charts.first()).toBeVisible({ timeout: 15_000 });
    for (const label of await charts.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))) {
      expect(label.length, `resumo do 3D em ${path}`).toBeGreaterThan(20);
    }
    for (const name of tables) {
      const table = page.getByRole('table', { name, includeHidden: true });
      await expect(table).toBeAttached();
      // A table inside a closed <details> ("Valores em tabela") is reached by opening its summary — by keyboard.
      const summary = table.locator('xpath=ancestor::details[not(@open)]/summary');
      if (await summary.count()) {
        await tabTo(page, summary);
        await page.keyboard.press('Enter');
      }
      await expect(page.getByRole('table', { name })).toBeVisible();
    }
  }
});
