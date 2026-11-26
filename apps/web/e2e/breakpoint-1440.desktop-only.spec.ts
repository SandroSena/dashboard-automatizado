import { expect, test, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

test.use({ storageState: SANDRO });

/** Largura do SVG do Ritmo do mês (desenhado na largura real — Fase 2 premium) e da moldura. */
async function sizes(page: Page) {
  const figure = page.getByRole('figure', { name: 'Ritmo do mês' });
  const svg = page.getByTestId('month-pace-chart').locator('svg').first();
  const [f, s] = await Promise.all([figure.boundingBox(), svg.boundingBox()]);
  if (!f || !s) throw new Error('gráfico não renderizado');
  return { figure: Math.round(f.width), svg: Math.round(s.width) };
}

// Fase 5 (ADR 0022) + Fase 7: o Ritmo do mês é "Médio" (2/3) no padrão em qualquer desktop; a
// largura muda com a tela (máx. 1440) e o gráfico precisa re-medir nos dois sentidos.
test('resize atravessando 1440: o Ritmo do mês (2/3) re-mede e acompanha a moldura', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.goto('/');
  await expect(page.getByTestId('month-pace-chart').locator('svg').first()).toBeVisible();
  const wide = await sizes(page);
  expect(wide.svg).toBeLessThanOrEqual(wide.figure);

  // < 1440: a coluna de 2/3 fica mais estreita — o gráfico encolhe junto.
  await page.setViewportSize({ width: 1100, height: 1000 });
  await expect.poll(async () => (await sizes(page)).svg).toBeLessThan(wide.svg - 40);
  const desktop = await sizes(page);
  expect(desktop.svg).toBeLessThanOrEqual(desktop.figure);

  // E volta: ≥ 1440 cresce de novo sem estourar a coluna.
  await page.setViewportSize({ width: 1500, height: 1000 });
  await expect.poll(async () => (await sizes(page)).svg).toBeGreaterThan(desktop.svg + 40);
  const back = await sizes(page);
  expect(back.svg).toBeLessThanOrEqual(back.figure);
  expect(Math.abs(back.svg - wide.svg)).toBeLessThanOrEqual(2);
});
