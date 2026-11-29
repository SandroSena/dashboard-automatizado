import { expect, test, type APIRequestContext } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Status financeiro (ADR 0028, revisão de 2026-11-29): a página abre pelo menu, mostra o mês
 * corrente e o próximo (lado a lado no computador, empilhados no celular) com os números da API,
 * e o ponto de partida, definido em Preferências, aparece nela. Roda no desktop e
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

test('abre pelo menu e mostra os dois meses, o gráfico e o mês a mês (só pessoal)', async ({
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

  // Dois cartões: o mês corrente e o próximo (revisão de 2026-11-29 do ADR 0028).
  const current = page.getByRole('region', { name: / Em andamento$/ });
  const next = page.getByRole('region', { name: / Próximo mês$/ });
  await expect(current.getByTestId('pair-result')).toContainText('R$');
  await expect(current.getByTestId('pair-closing')).toContainText('R$');
  await expect(current.getByTestId('today-line')).toContainText('Hoje,');
  await expect(next.getByTestId('pair-result')).toContainText('R$');
  await expect(next.getByTestId('pair-closing')).toContainText('R$');
  // "Hoje", o ponto mais baixo e o gráfico são só do corrente.
  await expect(next.getByTestId('today-line')).toHaveCount(0);
  await expect(next.getByTestId('lowest-note')).toHaveCount(0);
  await expect(page.getByRole('figure', { name: 'Saldo dia a dia' })).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Mês a mês', exact: true })).toBeVisible();

  const a = await current.boundingBox();
  const b = await next.boundingBox();
  const chart = await page.getByRole('figure', { name: 'Saldo dia a dia' }).boundingBox();
  expect(a && b && chart).toBeTruthy();
  if (!a || !b || !chart) return;
  if (isMobile) {
    // Celular: um embaixo do outro, o corrente primeiro, os dois antes do gráfico.
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height - 1);
    expect(chart.y).toBeGreaterThanOrEqual(b.y + b.height - 1);
    await expect(
      page.getByRole('list', { name: 'Saldo mês a mês' }).getByRole('listitem').last(),
    ).toContainText('Próximo');
  } else {
    // Computador: lado a lado, com a conta alinhada linha a linha.
    expect(b.x).toBeGreaterThan(a.x + a.width - 1);
    expect(Math.abs(b.y - a.y)).toBeLessThan(2);
    const ra = await current.getByTestId('result-row').boundingBox();
    const rb = await next.getByTestId('result-row').boundingBox();
    expect(ra && rb && Math.abs(ra.y - rb.y) < 2).toBe(true);
    const table = page.getByRole('table', { name: /Saldo mês a mês/ });
    await expect(table.getByRole('columnheader', { name: 'Resultado do mês' })).toBeVisible();
    await expect(table.getByRole('row').last()).toContainText('Próximo');
  }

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
