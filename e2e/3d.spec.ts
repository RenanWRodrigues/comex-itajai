import { test, expect, type Locator } from '@playwright/test';

/** Cheap fingerprint of what a canvas currently shows. */
const fingerprint = (canvas: Locator) =>
  canvas.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]!) >>> 0;
    return h;
  });

const globeCanvas = (page: import('@playwright/test').Page) => page.locator('[data-testid="globe"] canvas');

/** Waits until the canvas stops changing (map texture applied, layout settled): fixed sleeps race under load. */
async function waitStable(canvas: Locator) {
  let prev = -1;
  await expect
    .poll(
      async () => {
        const cur = await fingerprint(canvas);
        const same = cur === prev;
        prev = cur;
        return same;
      },
      { intervals: [500], timeout: 15_000 },
    )
    .toBe(true);
}

async function waitPainted(page: import('@playwright/test').Page) {
  await expect
    .poll(() =>
      globeCanvas(page).evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data[3]),
    )
    .toBeGreaterThan(0);
}

test('os três gráficos 3D têm nome acessível e tabela equivalente', async ({ page }) => {
  await page.goto('/_3d?static=1');
  await expect(page.getByRole('img', { name: /Rotas marítimas de Itajaí/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Demurrage por armador e mês/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Superfície de dias médios/ })).toBeVisible();
  for (const name of ['Desempenho por rota', 'Demurrage por armador e mês', 'Etapas por semana']) {
    await expect(page.getByRole('table', { name })).toBeAttached();
  }
});

test('o mapa vem do próprio app, sem nenhuma requisição externa', async ({ page, baseURL }) => {
  const external: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL!) && !r.url().startsWith('data:')) external.push(r.url());
  });
  const world = page.waitForResponse((r) => r.url().endsWith('/world/countries-110m.json'));
  await page.goto('/_3d?static=1');
  expect((await world).status()).toBe(200);
  await waitPainted(page);
  expect(external).toEqual([]);
});

test('pausar e girar alternam o botão', async ({ page }) => {
  await page.goto('/_3d');
  const globe = page.getByTestId('globe');
  await globe.getByRole('button', { name: 'Pausar' }).click();
  await expect(globe.getByRole('button', { name: 'Girar' })).toBeVisible();
  await globe.getByRole('button', { name: 'Girar' }).click();
  await expect(globe.getByRole('button', { name: 'Pausar' })).toBeVisible();
});

test('arrastar gira, + aproxima e Centralizar volta à vista inicial', async ({ page }) => {
  const world = page.waitForResponse((r) => r.url().endsWith('/world/countries-110m.json'));
  await page.goto('/_3d?static=1');
  await world;
  await waitPainted(page);
  const canvas = globeCanvas(page);
  await waitStable(canvas); // map texture applied: a fixed sleep raced it under load
  const initial = await fingerprint(canvas);

  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => fingerprint(canvas)).not.toBe(initial);

  const globe = page.getByTestId('globe');
  await globe.getByRole('button', { name: 'Centralizar' }).click();
  await expect.poll(() => fingerprint(canvas), { timeout: 5000 }).toBe(initial);

  await globe.getByRole('button', { name: 'Aproximar' }).click();
  await expect.poll(() => fingerprint(canvas)).not.toBe(initial);
});

test.describe('com prefers-reduced-motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nada gira e o botão começa em Girar', async ({ page }) => {
    const world = page.waitForResponse((r) => r.url().endsWith('/world/countries-110m.json'));
    await page.goto('/_3d');
    await world;
    await waitPainted(page);
    await expect(page.getByTestId('globe').getByRole('button', { name: 'Girar' })).toBeVisible();
    const canvas = globeCanvas(page);
    await waitStable(canvas);
    const a = await fingerprint(canvas);
    await page.waitForTimeout(5500); // longer than the 4 s "resume after interaction" window
    expect(await fingerprint(canvas)).toBe(a);
  });
});
