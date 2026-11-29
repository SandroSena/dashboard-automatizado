import { expect, test, type APIRequestContext } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Status financeiro (ADR 0028): a página abre pelo menu, mostra a conta do mês corrente com os
 * números da API e o ponto de partida, definido em Preferências, aparece nela. Roda no desktop e
 * no 360. O ponto de partida do Sandro é removido no fim (o seed não tem nenhum).
 */
test.use({ storageState: SANDRO });

const ORIGIN = 'http://localhost:5173';

async function clearStartingPoint(request: APIRequestContext) {
  const res = await request.delete('/api/me/starting-balance', { headers: { origin: ORIGIN } });
  expect(res.status()).toBe(204);
}

test.afterEach(async ({ request }) => {
  await clearStartingPoint(request);
});

test('abre pelo menu e mostra a conta, o gráfico e o mês a mês (só pessoal)', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  if (isMobile) {
    await page.getByRole('button', { name: 'Menu' }).click();
  }
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Status financeiro' })
    .click();
  await expect(page).toHaveURL(/\/status-financeiro/);
  await expect(page.getByRole('heading', { level: 1, name: 'Status financeiro' })).toBeVisible();
  await expect(page.getByText('Só seu · Pessoal')).toBeVisible();

  const hero = page.getByRole('region', { name: /Saldo previsto em/ });
  await expect(hero.getByTestId('status-figure')).toContainText('R$');
  await expect(hero).toContainText('Hoje,');
  await expect(page.getByRole('region', { name: /A conta de / })).toBeVisible();
  await expect(page.getByRole('figure', { name: 'Saldo dia a dia' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Mês a mês' })).toBeVisible();

  if (!isMobile) {
    // Só pessoal: o "Casal" do cabeçalho fica indisponível nesta tela.
    await expect(page.getByRole('tab', { name: 'Casal' })).toHaveAttribute('aria-disabled', 'true');
  }
});

test('ponto de partida em Preferências entra no status', async ({ page }) => {
  await page.goto('/status-financeiro');
  const note = page.getByRole('complementary', { name: 'Como a conta é feita' });
  await note.getByRole('link', { name: 'Ajustar ponto de partida' }).click();
  await expect(page).toHaveURL(/\/preferencias.*#ponto-de-partida/);

  const section = page.getByRole('region', { name: 'Ponto de partida do saldo' });
  await section.getByLabel('Data').fill('2026-01-31');
  await section.getByText('Tinha dinheiro', { exact: true }).click();
  await section.getByLabel('Valor').fill('2.300,00');
  await expect(section.getByTestId('starting-balance-confirmation')).toContainText(
    'Em 31 de janeiro de 2026 você tinha R$',
  );
  await section.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Ponto de partida salvo', { exact: true })).toBeVisible();

  await page.goto('/status-financeiro');
  await expect(page.getByRole('complementary', { name: 'Como a conta é feita' })).toContainText(
    'você tinha R$ 2.300,00 no fim de 31/01/2026',
  );
});
