import { expect, test, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

test.use({ storageState: SANDRO });

const blockOrder = (page: Page) =>
  page
    .getByTestId('dashboard-grid')
    .locator(':scope > [data-block]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-block')));

/** Volta o painel do Sandro ao padrão (o banco de dev é compartilhado entre os specs). */
async function restoreDefault(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Editar painel' }).click();
  await page.getByRole('button', { name: 'Restaurar padrão' }).click();
  await page.getByRole('button', { name: 'Salvar painel' }).click();
  await expect(page.getByTestId('dashboard-grid')).toBeVisible();
}

// Antes também: um layout salvo numa fase anterior traria os blocos novos com o selo "Novo".
test.beforeEach(async ({ page }) => {
  await restoreDefault(page);
});

test.afterEach(async ({ page }) => {
  await restoreDefault(page);
});

test('editar painel: ocultar, reordenar, salvar e continuar igual depois de recarregar', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('dashboard-grid')).toBeVisible();
  // Padrão revisto em 2026-11-29 (Próximas parcelas no fim, com o "Seguro do carro" do seed);
  // Destaques, Fluxo de caixa e Maiores gastos começam ocultos.
  await expect
    .poll(() => blockOrder(page))
    .toEqual([
      'summary',
      'month-pace',
      'spending-by-category',
      'budget-vs-actual',
      'recurring-forecast',
      'month-days',
      'recent-transactions',
      'spending-by-bank',
      'evolution',
      'upcoming-installments',
    ]);
  await expect(
    page
      .getByRole('region', { name: 'Próximas parcelas' })
      // Lista ("parcela 4 de 10") ou linha do tempo por mês ("Seguro do carro · 4 de 10").
      .getByText(/(parcela|·) \d+ de 10/)
      .first(),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Editar painel' }).click();
  const isMobile = (page.viewportSize()?.width ?? 0) < 640;
  const scope = isMobile ? page.getByRole('dialog', { name: 'Editar painel' }) : page;
  if (!isMobile) {
    await expect(page.getByRole('heading', { level: 1, name: 'Editar painel' })).toBeFocused();
  }

  await scope.getByRole('button', { name: 'Ocultar Lançamentos recentes' }).click();
  await scope.getByRole('button', { name: 'Subir Próximas parcelas' }).click();
  await scope.getByRole('button', { name: 'Salvar painel' }).click();
  await expect(page.getByText('Painel salvo.').first()).toBeVisible();

  const expected = [
    'summary',
    'month-pace',
    'spending-by-category',
    'budget-vs-actual',
    'recurring-forecast',
    'month-days',
    'spending-by-bank',
    'upcoming-installments',
    'evolution',
  ];
  await expect.poll(() => blockOrder(page)).toEqual(expected);
  await page.reload();
  await expect.poll(() => blockOrder(page)).toEqual(expected);
});

test('casal em edição: saldo, convite e membros ficam inertes (o Tab não para neles)', async ({
  page,
}) => {
  test.skip((page.viewportSize()?.width ?? 0) < 640, 'no celular a edição é a tela cheia (modal)');
  await page.goto('/?escopo=casal');
  await expect(page.getByTestId('balance-sentence')).toBeVisible();
  await page.getByRole('button', { name: 'Editar painel' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Editar painel do casal' }),
  ).toBeFocused();

  const stops: string[] = [];
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      return {
        inert: Boolean(el?.closest('[inert]')),
        name: el?.getAttribute('aria-label') ?? (el?.textContent ?? '').trim().slice(0, 40),
      };
    });
    expect(info.inert, `foco em elemento inerte: ${info.name}`).toBe(false);
    stops.push(info.name);
  }
  expect(stops.some((n) => /^Registrar acerto/.test(n))).toBe(false);
  expect(stops.some((n) => /Sair do casal/.test(n))).toBe(false);
  await page.getByRole('button', { name: 'Cancelar' }).click();
});
