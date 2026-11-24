import { expect, test, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

test.use({ storageState: SANDRO });

/** Largura do SVG do Fluxo de caixa e da moldura (figure) que o contém. */
async function sizes(page: Page) {
  const figure = page.getByRole('figure', { name: 'Fluxo de caixa' });
  const svg = page.getByTestId('cash-flow-chart').locator('svg.recharts-surface');
  const [f, s] = await Promise.all([figure.boundingBox(), svg.boundingBox()]);
  if (!f || !s) throw new Error('gráfico não renderizado');
  return { figure: Math.round(f.width), svg: Math.round(s.width) };
}

test('resize atravessando 1440: o Fluxo de caixa re-mede (grade 4/5/3 ↔ 6+6)', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.goto('/');
  await expect(page.getByTestId('cash-flow-chart').locator('svg.recharts-surface')).toBeVisible();
  const wide = await sizes(page);
  expect(wide.svg).toBeLessThanOrEqual(wide.figure);

  // < 1440: o Fluxo passa de 4 para 6 colunas — fica mais largo e acompanha a moldura.
  await page.setViewportSize({ width: 1300, height: 1000 });
  await expect.poll(async () => (await sizes(page)).svg).toBeGreaterThan(wide.svg + 40);
  const desktop = await sizes(page);
  expect(desktop.svg).toBeLessThanOrEqual(desktop.figure);

  // E volta: ≥ 1440 encolhe de novo sem estourar a coluna.
  await page.setViewportSize({ width: 1500, height: 1000 });
  await expect.poll(async () => (await sizes(page)).svg).toBeLessThan(desktop.svg - 40);
  const back = await sizes(page);
  expect(back.svg).toBeLessThanOrEqual(back.figure);
  expect(Math.abs(back.svg - wide.svg)).toBeLessThanOrEqual(2);
});
